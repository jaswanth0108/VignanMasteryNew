from datetime import date, datetime
from io import BytesIO
from typing import Any

import openpyxl
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction

from academics.models import (
    AcademicYear,
    ClassGroup,
    Semester,
    StudentClassAssignment,
    StudentProfile,
)
from accounts.permissions import (
    can_import_into_class_group,
    can_manage_department,
    is_admin,
    is_teacher,
)
from institution.models import Department

User = get_user_model()

MANDATORY_FIELDS = (
    "reg_no",
    "full_name",
    "department",
    "academic_year",
    "year_of_study",
    "semester",
    "section",
    "class_name",
    "college_email",
    "mobile",
)

OPTIONAL_FIELDS = ("dob", "status")
ALL_FIELDS = MANDATORY_FIELDS + OPTIONAL_FIELDS


def inspect_workbook(file_obj) -> tuple[list[str], dict[str, list[str]]]:
    """Return sheet names and header row values per sheet from an .xlsx file."""
    file_obj.seek(0)
    wb = openpyxl.load_workbook(file_obj, read_only=True, data_only=True)
    sheet_names = list(wb.sheetnames)
    headers_by_sheet: dict[str, list[str]] = {}
    for name in sheet_names:
        ws = wb[name]
        first_row = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), ())
        headers_by_sheet[name] = [
            str(cell).strip() if cell is not None else "" for cell in first_row
        ]
    wb.close()
    return sheet_names, headers_by_sheet


def _normalize_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def _parse_dob(value: Any) -> tuple[str | None, str | None]:
    if value is None or str(value).strip() == "":
        return None, None
    if isinstance(value, datetime):
        return value.date().isoformat(), None
    if isinstance(value, date):
        return value.isoformat(), None
    raw = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(raw, fmt).date().isoformat(), None
        except ValueError:
            continue
    return None, "Invalid DOB format (expected YYYY-MM-DD or DD/MM/YYYY)."


def _extract_rows_from_sheet(
    file_obj, sheet_name: str, column_mapping: dict[str, str]
) -> list[dict[str, Any]]:
    file_obj.seek(0)
    wb = openpyxl.load_workbook(file_obj, read_only=True, data_only=True)
    if sheet_name not in wb.sheetnames:
        wb.close()
        raise ValueError(f"Sheet '{sheet_name}' not found in workbook.")
    ws = wb[sheet_name]
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, None)
    if header_row is None:
        wb.close()
        return []
    headers = [str(h).strip() if h is not None else "" for h in header_row]
    header_index = {h: idx for idx, h in enumerate(headers) if h}

    extracted = []
    for row_num, row_values in enumerate(rows_iter, start=2):
        if all(v is None or str(v).strip() == "" for v in row_values):
            continue
        record: dict[str, Any] = {"row_number": row_num}
        for field in ALL_FIELDS:
            mapped_header = column_mapping.get(field, field)
            idx = header_index.get(mapped_header)
            raw_val = row_values[idx] if idx is not None and idx < len(row_values) else None
            record[field] = _normalize_cell(raw_val)
        extracted.append(record)
    wb.close()
    return extracted


def validate_import_rows(
    rows: list[dict[str, Any]],
    actor,
    allow_existing_update: bool = False,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Validate extracted/corrected student rows against DB and actor's RBAC scope."""
    departments_by_code = {d.code.upper(): d for d in Department.objects.all()}
    departments_by_name = {d.name.upper(): d for d in Department.objects.all()}
    existing_reg_nos = {
        r.upper() for r in StudentProfile.objects.values_list("reg_no", flat=True)
    }
    academic_years = {ay.name.strip(): ay for ay in AcademicYear.objects.all()}

    seen_reg_nos: set[str] = set()
    valid_rows: list[dict[str, Any]] = []
    invalid_rows: list[dict[str, Any]] = []

    for idx, raw_row in enumerate(rows, start=1):
        row = {k: _normalize_cell(raw_row.get(k)) for k in ALL_FIELDS}
        row["row_number"] = raw_row.get("row_number", idx + 1)
        errors: list[str] = []

        # Mandatory fields check
        for field in MANDATORY_FIELDS:
            if not row[field]:
                errors.append(f"Missing mandatory field: {field}")

        # Duplicate check in file & DB
        reg_upper = row["reg_no"].upper()
        if reg_upper:
            if reg_upper in seen_reg_nos:
                errors.append(f"Duplicate Registration No '{row['reg_no']}' in file.")
            seen_reg_nos.add(reg_upper)
            if not allow_existing_update and reg_upper in existing_reg_nos:
                errors.append(f"Registration No '{row['reg_no']}' already exists in database.")

        # Department lookup & RBAC
        dept = None
        if row["department"]:
            dept_key = row["department"].upper()
            dept = departments_by_code.get(dept_key) or departments_by_name.get(dept_key)
            if dept is None:
                errors.append(f"Invalid department '{row['department']}'.")
            elif not is_admin(actor) and not is_teacher(actor):
                if not can_manage_department(actor, dept):
                    errors.append(
                        f"You are not permitted to import students into department '{dept.code}'."
                    )

        # Year of study
        year_of_study = None
        if row["year_of_study"]:
            try:
                year_of_study = int(row["year_of_study"])
                if not (1 <= year_of_study <= 6):
                    errors.append("year_of_study must be between 1 and 6.")
            except ValueError:
                errors.append("year_of_study must be an integer.")

        # Semester
        semester_num = None
        if row["semester"]:
            try:
                semester_num = int(row["semester"])
                if not (1 <= semester_num <= 12):
                    errors.append("semester must be between 1 and 12.")
            except ValueError:
                errors.append("semester must be an integer.")

        # Email format
        if row["college_email"]:
            try:
                validate_email(row["college_email"])
            except DjangoValidationError:
                errors.append("Invalid college_email format.")

        # DOB
        parsed_dob, dob_err = _parse_dob(row["dob"])
        if dob_err:
            errors.append(dob_err)
        else:
            row["dob"] = parsed_dob or ""

        # Account status
        status_val = (row["status"] or StudentProfile.Status.ACTIVE).upper()
        if status_val not in StudentProfile.Status.values:
            errors.append(
                f"Invalid status '{row['status']}'. Allowed: {', '.join(StudentProfile.Status.values)}."
            )
        else:
            row["status"] = status_val

        # ClassGroup lookup & Teacher RBAC
        if dept is not None and year_of_study is not None and row["academic_year"] and row["section"]:
            ay = academic_years.get(row["academic_year"])
            cg = None
            if ay is not None:
                cg = ClassGroup.objects.filter(
                    department=dept,
                    academic_year=ay,
                    year_of_study=year_of_study,
                    section__iexact=row["section"],
                ).first()
            if is_teacher(actor):
                if cg is None or not can_import_into_class_group(actor, cg):
                    errors.append(
                        "You are not permitted to import students into this class group."
                    )

        if errors:
            invalid_rows.append({**row, "errors": errors})
        else:
            valid_rows.append(row)

    return valid_rows, invalid_rows


@transaction.atomic
def execute_student_import(rows: list[dict[str, Any]], actor) -> tuple[int, int]:
    """Create or update Student users, profiles, and class assignments."""
    created_count = 0
    updated_count = 0

    for row in rows:
        dept_key = row["department"].upper()
        dept = Department.objects.filter(code__iexact=dept_key).first() or Department.objects.get(
            name__iexact=row["department"]
        )
        academic_year, _ = AcademicYear.objects.get_or_create(name=row["academic_year"])
        semester_num = int(row["semester"])
        semester, _ = Semester.objects.get_or_create(
            academic_year=academic_year,
            number=semester_num,
            defaults={"name": f"Semester {semester_num}", "is_active": True},
        )
        year_of_study = int(row["year_of_study"])
        section = row["section"].upper()
        class_group, _ = ClassGroup.objects.get_or_create(
            department=dept,
            academic_year=academic_year,
            year_of_study=year_of_study,
            section=section,
            defaults={
                "semester": semester,
                "name": row["class_name"],
            },
        )
        # Double-check RBAC at execution time as defense-in-depth
        if not can_import_into_class_group(actor, class_group):
            raise PermissionError(f"Not permitted to import into {class_group.name}.")

        reg_no = row["reg_no"].strip()
        status_val = row.get("status") or StudentProfile.Status.ACTIVE
        is_active = status_val == StudentProfile.Status.ACTIVE
        dob_val = date.fromisoformat(row["dob"]) if row.get("dob") else None

        user = User.objects.filter(login_id__iexact=reg_no).first()
        if user is None:
            user = User.objects.create_user(
                login_id=reg_no,
                password=f"{reg_no}@123",
                full_name=row["full_name"],
                email=row["college_email"],
                role=User.Role.STUDENT,
                is_active=is_active,
                must_change_password=True,
            )
            created_count += 1
        else:
            user.full_name = row["full_name"]
            user.email = row["college_email"]
            user.is_active = is_active
            user.save(update_fields=["full_name", "email", "is_active"])
            updated_count += 1

        profile, _ = StudentProfile.objects.update_or_create(
            user=user,
            defaults={
                "reg_no": reg_no,
                "department": dept,
                "class_group": class_group,
                "college_email": row["college_email"],
                "mobile": row["mobile"],
                "dob": dob_val,
                "status": status_val,
            },
        )
        StudentClassAssignment.objects.get_or_create(
            student=profile,
            class_group=class_group,
            academic_year=academic_year,
            defaults={"is_active": True},
        )

    return created_count, updated_count


def build_error_report_xlsx(invalid_rows: list[dict[str, Any]]) -> bytes:
    """Generate an .xlsx error report containing invalid rows and their error messages."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Import Errors"
    headers = ["row_number", *ALL_FIELDS, "errors"]
    ws.append(headers)
    for row in invalid_rows:
        ws.append(
            [
                row.get("row_number", ""),
                *(row.get(field, "") for field in ALL_FIELDS),
                "; ".join(row.get("errors", [])),
            ]
        )
    buf = BytesIO()
    wb.save(buf)
    wb.close()
    return buf.getvalue()
