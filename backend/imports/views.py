from django.core.files.base import ContentFile
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsStaffImportPermitted, is_admin
from audit.services import log_audit
from imports.models import StudentImportBatch
from imports.services import (
    _extract_rows_from_sheet,
    build_error_report_xlsx,
    execute_student_import,
    inspect_workbook,
    validate_import_rows,
)


def _get_authorized_batch(request, batch_id) -> StudentImportBatch:
    batch = get_object_or_404(StudentImportBatch, pk=batch_id)
    if not is_admin(request.user) and batch.uploaded_by_id != request.user.id:
        raise PermissionDenied("You do not have access to this import batch.")
    return batch


class StudentImportUploadView(APIView):
    """Upload an .xlsx workbook and return batch_id + sheet names + headers."""

    permission_classes = [IsStaffImportPermitted]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response(
                {"detail": "No file uploaded. Expected multipart field 'file'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not upload.name.lower().endswith(".xlsx"):
            return Response(
                {"detail": "Only .xlsx Excel files are supported."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            sheet_names, headers_by_sheet = inspect_workbook(upload)
        except Exception as exc:
            return Response(
                {"detail": f"Unable to parse .xlsx file: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        upload.seek(0)
        batch = StudentImportBatch.objects.create(
            uploaded_by=request.user,
            file=upload,
            original_filename=upload.name,
            sheet_names=sheet_names,
            status=StudentImportBatch.Status.UPLOADED,
        )
        log_audit(
            actor=request.user,
            action="STUDENT_IMPORT_UPLOADED",
            target_type="StudentImportBatch",
            target_id=str(batch.id),
            details={"filename": upload.name, "sheets": sheet_names},
            request=request,
        )
        return Response(
            {
                "batch_id": str(batch.id),
                "filename": batch.original_filename,
                "sheet_names": sheet_names,
                "headers_by_sheet": headers_by_sheet,
            },
            status=status.HTTP_201_CREATED,
        )


class StudentImportPreviewView(APIView):
    """Validate mapped rows in the selected sheet and return valid/invalid rows."""

    permission_classes = [IsStaffImportPermitted]
    parser_classes = [JSONParser]

    def post(self, request, batch_id):
        batch = _get_authorized_batch(request, batch_id)
        sheet_name = request.data.get("sheet_name") or (
            batch.sheet_names[0] if batch.sheet_names else ""
        )
        column_mapping = request.data.get("column_mapping") or {}
        allow_existing_update = bool(request.data.get("allow_existing_update", False))

        if not isinstance(column_mapping, dict):
            return Response(
                {"detail": "column_mapping must be a JSON object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with batch.file.open("rb") as fh:
                extracted_rows = _extract_rows_from_sheet(fh, sheet_name, column_mapping)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        valid_rows, invalid_rows = validate_import_rows(
            extracted_rows, request.user, allow_existing_update=allow_existing_update
        )
        batch.selected_sheet = sheet_name
        batch.column_mapping = column_mapping
        batch.valid_rows = valid_rows
        batch.invalid_rows = invalid_rows
        batch.status = StudentImportBatch.Status.PREVIEWED
        batch.save(
            update_fields=[
                "selected_sheet",
                "column_mapping",
                "valid_rows",
                "invalid_rows",
                "status",
                "updated_at",
            ]
        )

        return Response(
            {
                "batch_id": str(batch.id),
                "sheet_name": sheet_name,
                "total_rows": len(extracted_rows),
                "valid_count": len(valid_rows),
                "invalid_count": len(invalid_rows),
                "valid_rows": valid_rows,
                "invalid_rows": invalid_rows,
            },
            status=status.HTTP_200_OK,
        )


class StudentImportConfirmView(APIView):
    """Confirm valid rows (plus any corrected rows), create/update students, and generate error report."""

    permission_classes = [IsStaffImportPermitted]
    parser_classes = [JSONParser]

    def post(self, request, batch_id):
        batch = _get_authorized_batch(request, batch_id)
        corrected_rows = request.data.get("corrected_rows") or []
        allow_existing_update = bool(request.data.get("allow_existing_update", False))

        rows_to_import = list(batch.valid_rows)
        remaining_invalid: list[dict] = []

        if corrected_rows:
            revalidated_valid, revalidated_invalid = validate_import_rows(
                corrected_rows, request.user, allow_existing_update=allow_existing_update
            )
            # Avoid duplicate reg_nos against already-valid rows
            existing_valid_regs = {r["reg_no"].upper() for r in rows_to_import}
            for row in revalidated_valid:
                if row["reg_no"].upper() in existing_valid_regs:
                    remaining_invalid.append(
                        {**row, "errors": [f"Duplicate Registration No '{row['reg_no']}'."]}
                    )
                else:
                    existing_valid_regs.add(row["reg_no"].upper())
                    rows_to_import.append(row)
            remaining_invalid.extend(revalidated_invalid)
        else:
            remaining_invalid = list(batch.invalid_rows)

        try:
            created_count, updated_count = execute_student_import(rows_to_import, request.user)
        except PermissionError as exc:
            raise PermissionDenied(str(exc))

        batch.created_count = created_count
        batch.updated_count = updated_count
        batch.invalid_rows = remaining_invalid
        batch.status = StudentImportBatch.Status.COMPLETED

        if remaining_invalid:
            xlsx_bytes = build_error_report_xlsx(remaining_invalid)
            batch.error_report_file.save(
                f"import_errors_{batch.id}.xlsx",
                ContentFile(xlsx_bytes),
                save=False,
            )

        batch.save()
        log_audit(
            actor=request.user,
            action="STUDENTS_IMPORTED",
            target_type="StudentImportBatch",
            target_id=str(batch.id),
            details={
                "created_count": created_count,
                "updated_count": updated_count,
                "remaining_invalid_count": len(remaining_invalid),
            },
            request=request,
        )

        return Response(
            {
                "batch_id": str(batch.id),
                "status": batch.status,
                "created_count": created_count,
                "updated_count": updated_count,
                "remaining_invalid_count": len(remaining_invalid),
                "invalid_rows": remaining_invalid,
                "has_error_report": bool(remaining_invalid),
            },
            status=status.HTTP_200_OK,
        )


class StudentImportErrorReportView(APIView):
    """Download .xlsx error report for any remaining invalid rows in a batch."""

    permission_classes = [IsStaffImportPermitted]

    def get(self, request, batch_id):
        batch = _get_authorized_batch(request, batch_id)
        if batch.error_report_file:
            with batch.error_report_file.open("rb") as fh:
                content = fh.read()
        else:
            content = build_error_report_xlsx(batch.invalid_rows)

        response = HttpResponse(
            content,
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        response["Content-Disposition"] = f'attachment; filename="import_errors_{batch.id}.xlsx"'
        return response
