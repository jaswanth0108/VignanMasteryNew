from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Subject
from accounts.permissions import IsTeacherOrAbove
from audit.services import log_audit
from questionbank.models import (
    CodingQuestionDetail,
    MCQQuestionDetail,
    Question,
    QuestionImportBatch,
    TestCase,
)
from questionbank.serializers import (
    QuestionImportApproveSerializer,
    QuestionImportBatchSerializer,
    QuestionSerializer,
    TestCaseSerializer,
)
from questionbank.services import (
    MissingDependencyError,
    OCRDisabledError,
    extract_text_from_docx,
    extract_text_from_pdf,
    parse_questions_from_text,
)


class QuestionViewSet(viewsets.ModelViewSet):
    """CRUD, search, filter, and archive endpoints for Question Bank (staff only)."""

    serializer_class = QuestionSerializer
    permission_classes = [IsTeacherOrAbove]

    def get_queryset(self):
        qs = (
            Question.objects.select_related("subject", "created_by", "coding_detail", "mcq_detail")
            .prefetch_related("test_cases")
            .all()
        )
        params = self.request.query_params
        qtype = params.get("question_type")
        if qtype:
            qs = qs.filter(question_type=qtype)
        subject_id = params.get("subject")
        if subject_id:
            qs = qs.filter(subject_id=subject_id)
        difficulty = params.get("difficulty")
        if difficulty:
            qs = qs.filter(difficulty=difficulty)
        q_status = params.get("status")
        if q_status:
            qs = qs.filter(status=q_status)
        topic = params.get("topic")
        if topic:
            qs = qs.filter(topic__icontains=topic.strip())
        search = params.get("search")
        if search:
            term = search.strip()
            qs = qs.filter(
                Q(title__icontains=term)
                | Q(topic__icontains=term)
                | Q(coding_detail__statement__icontains=term)
                | Q(mcq_detail__statement__icontains=term)
            )
        return qs

    def perform_create(self, serializer):
        question = serializer.save()
        log_audit(
            actor=self.request.user,
            action="QUESTION_CREATED",
            target_type="Question",
            target_id=question.id,
            details={"question_type": question.question_type, "title": question.title},
            request=self.request,
        )

    def perform_update(self, serializer):
        question = serializer.save()
        log_audit(
            actor=self.request.user,
            action="QUESTION_UPDATED",
            target_type="Question",
            target_id=question.id,
            details={"version": question.version, "status": question.status},
            request=self.request,
        )

    def perform_destroy(self, instance):
        qid = instance.id
        title = instance.title
        instance.delete()
        log_audit(
            actor=self.request.user,
            action="QUESTION_DELETED",
            target_type="Question",
            target_id=qid,
            details={"title": title},
            request=self.request,
        )

    @action(detail=True, methods=["post"], url_path="archive")
    def archive(self, request, pk=None):
        question = self.get_object()
        question.status = Question.Status.ARCHIVED
        question.save(update_fields=["status", "updated_at"])
        log_audit(
            actor=request.user,
            action="QUESTION_ARCHIVED",
            target_type="Question",
            target_id=question.id,
            request=request,
        )
        return Response(self.get_serializer(question).data)

    @action(detail=True, methods=["post"], url_path="publish")
    def publish(self, request, pk=None):
        question = self.get_object()
        question.status = Question.Status.PUBLISHED
        question.save(update_fields=["status", "updated_at"])
        log_audit(
            actor=request.user,
            action="QUESTION_PUBLISHED",
            target_type="Question",
            target_id=question.id,
            request=request,
        )
        return Response(self.get_serializer(question).data)

    @action(detail=True, methods=["get", "post"], url_path="test-cases")
    def test_cases(self, request, pk=None):
        question = self.get_object()
        if request.method == "GET":
            serializer = TestCaseSerializer(question.test_cases.all(), many=True)
            return Response(serializer.data)
        serializer = TestCaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tc = serializer.save(question=question)
        return Response(TestCaseSerializer(tc).data, status=status.HTTP_201_CREATED)


class TestCaseViewSet(viewsets.ModelViewSet):
    """Direct CRUD for individual test cases (staff only)."""

    queryset = TestCase.objects.select_related("question").all()
    serializer_class = TestCaseSerializer
    permission_classes = [IsTeacherOrAbove]


class QuestionImportUploadView(APIView):
    """Upload .docx, .pdf, or scanned PDF to stage candidate questions for teacher review."""

    permission_classes = [IsTeacherOrAbove]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.FILES.get("file")
        if uploaded_file is None:
            return Response(
                {"detail": "No file uploaded. Provide a .docx or .pdf file in 'file'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        file_name = uploaded_file.name or "upload"
        lower_name = file_name.lower()
        if lower_name.endswith(".docx"):
            file_type = "docx"
        elif lower_name.endswith(".pdf"):
            file_type = "pdf"
        else:
            return Response(
                {"detail": "Unsupported file type. Only .docx and .pdf files are supported."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        subject = None
        subject_id = request.data.get("subject") or request.data.get("subject_id")
        if subject_id:
            subject = get_object_or_404(Subject, pk=subject_id)

        ocr_used = False
        try:
            if file_type == "docx":
                extracted_text = extract_text_from_docx(uploaded_file)
            else:
                extracted_text, ocr_used = extract_text_from_pdf(uploaded_file)
                if ocr_used:
                    file_type = "scanned_pdf"
        except MissingDependencyError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except OCRDisabledError as exc:
            return Response(
                {"detail": str(exc), "ocr_enabled": False, "feature_flag": "ENABLE_OCR"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception as exc:
            return Response(
                {"detail": f"Failed to parse uploaded file: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        extracted_items = parse_questions_from_text(extracted_text)
        batch = QuestionImportBatch.objects.create(
            uploaded_by=request.user,
            subject=subject,
            file_name=file_name[:255],
            file_type=file_type,
            status=QuestionImportBatch.Status.PENDING_REVIEW,
            extracted_items=extracted_items,
            ocr_used=ocr_used,
        )
        log_audit(
            actor=request.user,
            action="QUESTION_IMPORT_UPLOADED",
            target_type="QuestionImportBatch",
            target_id=batch.id,
            details={
                "file_name": batch.file_name,
                "file_type": batch.file_type,
                "extracted_count": len(extracted_items),
                "ocr_used": ocr_used,
            },
            request=request,
        )
        return Response(QuestionImportBatchSerializer(batch).data, status=status.HTTP_201_CREATED)


class QuestionImportDetailView(APIView):
    """Retrieve a staged QuestionImportBatch for review/editing."""

    permission_classes = [IsTeacherOrAbove]

    def get(self, request, batch_id: int):
        batch = get_object_or_404(QuestionImportBatch.objects.select_related("uploaded_by", "subject"), pk=batch_id)
        return Response(QuestionImportBatchSerializer(batch).data, status=status.HTTP_200_OK)


class QuestionImportApproveView(APIView):
    """Approve reviewed import items and save them to the Question bank as draft or published."""

    permission_classes = [IsTeacherOrAbove]

    @transaction.atomic
    def post(self, request, batch_id: int):
        batch = get_object_or_404(QuestionImportBatch, pk=batch_id)
        if batch.status == QuestionImportBatch.Status.COMPLETED:
            return Response(
                {"detail": "This import batch has already been approved and completed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = QuestionImportApproveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        subject = batch.subject
        if "subject" in data and data["subject"] is not None:
            subject = get_object_or_404(Subject, pk=data["subject"])

        created_questions = []
        for item in data["items"]:
            question = Question.objects.create(
                title=item["title"],
                question_type=item["question_type"],
                subject=subject,
                topic=item.get("topic", ""),
                difficulty=item.get("difficulty", Question.Difficulty.MEDIUM),
                marks=item.get("marks", 1),
                negative_marks=item.get("negative_marks", 0),
                status=item.get("status", Question.Status.DRAFT),
                created_by=request.user,
            )
            if question.question_type == Question.QuestionType.CODING:
                CodingQuestionDetail.objects.create(
                    question=question,
                    statement=item["statement"],
                    explanation=item.get("explanation", ""),
                    io_format=item.get("io_format", ""),
                    constraints=item.get("constraints", ""),
                    allowed_languages=item.get("allowed_languages", []),
                )
                for idx, tc in enumerate(item.get("test_cases", [])):
                    tc_copy = dict(tc)
                    tc_copy.setdefault("order", idx)
                    TestCase.objects.create(question=question, **tc_copy)
            else:
                MCQQuestionDetail.objects.create(
                    question=question,
                    statement=item["statement"],
                    options=item.get("options", []),
                    correct_answers=item.get("correct_answers", []),
                    explanation=item.get("explanation", ""),
                )
            created_questions.append(question)

        batch.status = QuestionImportBatch.Status.COMPLETED
        batch.save(update_fields=["status"])

        log_audit(
            actor=request.user,
            action="QUESTION_IMPORT_APPROVED",
            target_type="QuestionImportBatch",
            target_id=batch.id,
            details={"created_count": len(created_questions)},
            request=request,
        )
        return Response(
            {
                "batch_id": batch.id,
                "status": batch.status,
                "created_count": len(created_questions),
                "questions": QuestionSerializer(created_questions, many=True).data,
            },
            status=status.HTTP_201_CREATED,
        )
