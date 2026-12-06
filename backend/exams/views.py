from datetime import timedelta
from decimal import Decimal

from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import (
    IsTeacherOrAbove,
    get_user_department,
    is_admin,
    is_principal,
    is_student,
)
from audit.services import log_audit
from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamQuestion,
    ExamViolationEvent,
)
from exams.serializers import (
    ExamAttemptSerializer,
    ExamBlueprintSectionSerializer,
    ExamSerializer,
    ExamViolationEventSerializer,
    LabMarksSerializer,
    StudentExamAnswerSerializer,
    StudentExamListSerializer,
    StudentExamQuestionSerializer,
)
from exams.services import (
    build_attempt_question_order,
    build_seb_config_xml,
    evaluate_attempt,
    finalize_attempt,
    generate_session_token,
    get_exam_leaderboard,
    is_desktop_request,
    is_seb_request,
    is_student_eligible,
)
from judge.models import CodeSubmission
from judge.serializers import TestCaseResultPublicSerializer
from judge.services import evaluate_submission_against_testcases
from questionbank.models import Question


def _scope_exams_for_user(qs, user):
    if is_admin(user) or is_principal(user):
        return qs
    if user.role in {User.Role.HOD, User.Role.TEACHER}:
        dept = get_user_department(user)
        if dept is not None:
            return qs.filter(Q(department=dept) | Q(department__isnull=True) | Q(created_by=user))
        return qs.filter(Q(department__isnull=True) | Q(created_by=user))
    if is_student(user):
        qs = qs.exclude(status__in=[Exam.Status.DRAFT, Exam.Status.CANCELLED])
        profile = getattr(user, "student_profile", None)
        if profile is not None:
            qs = qs.filter(Q(department=profile.department) | Q(department__isnull=True))
        return qs
    return qs.none()


def _get_attempt_for_student_or_staff(attempt_id: int, user, *, student_only: bool = False) -> ExamAttempt:
    attempt = get_object_or_404(
        ExamAttempt.objects.select_related("exam", "student"),
        pk=attempt_id,
    )
    if student_only:
        if attempt.student_id != user.id:
            raise PermissionDenied("You do not own this exam attempt.")
        return attempt
    if attempt.student_id == user.id:
        return attempt
    if user.role in {User.Role.TEACHER, User.Role.HOD, User.Role.PRINCIPAL, User.Role.ADMIN}:
        return attempt
    raise PermissionDenied("You do not have permission to access this exam attempt.")


class ExamViewSet(viewsets.ModelViewSet):
    """Exam CRUD, lifecycle actions, start, leaderboard, and report endpoints."""

    def get_permissions(self):
        if self.action in {
            "create",
            "update",
            "partial_update",
            "destroy",
            "publish",
            "pause",
            "cancel",
            "close",
            "evaluate",
            "release_results",
            "report",
        }:
            return [IsTeacherOrAbove()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if is_student(self.request.user) and self.action in {"list", "retrieve"}:
            return StudentExamListSerializer
        return ExamSerializer

    def get_queryset(self):
        qs = (
            Exam.objects.select_related("subject", "department", "semester", "created_by")
            .prefetch_related("sections", "exam_questions__question")
            .all()
        )
        qs = _scope_exams_for_user(qs, self.request.user)
        params = self.request.query_params
        exam_type = params.get("exam_type")
        if exam_type:
            qs = qs.filter(exam_type=exam_type)
        ex_status = params.get("status")
        if ex_status:
            qs = qs.filter(status=ex_status)
        subject_id = params.get("subject")
        if subject_id:
            qs = qs.filter(subject_id=subject_id)
        return qs

    def perform_create(self, serializer):
        exam = serializer.save()
        log_audit(
            actor=self.request.user,
            action="EXAM_CREATED",
            target_type="Exam",
            target_id=exam.id,
            details={"title": exam.title, "exam_type": exam.exam_type},
            request=self.request,
        )

    def _transition_status(self, request, new_status: str, audit_action: str):
        exam = self.get_object()
        exam.status = new_status
        update_fields = ["status", "updated_at"]
        if new_status == Exam.Status.RELEASED:
            exam.result_published = True
            update_fields.append("result_published")
        exam.save(update_fields=update_fields)
        log_audit(
            actor=request.user,
            action=audit_action,
            target_type="Exam",
            target_id=exam.id,
            details={"status": new_status},
            request=request,
        )
        return Response(ExamSerializer(exam, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="publish")
    def publish(self, request, pk=None):
        return self._transition_status(request, Exam.Status.PUBLISHED, "EXAM_PUBLISHED")

    @action(detail=True, methods=["post"], url_path="pause")
    def pause(self, request, pk=None):
        return self._transition_status(request, Exam.Status.PAUSED, "EXAM_PAUSED")

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        return self._transition_status(request, Exam.Status.CANCELLED, "EXAM_CANCELLED")

    @action(detail=True, methods=["post"], url_path="close")
    def close(self, request, pk=None):
        exam = self.get_object()
        now = timezone.now()
        for att in exam.attempts.filter(status=ExamAttempt.Status.IN_PROGRESS):
            finalize_attempt(att, auto=True, reason="teacher_closed")
        exam.status = Exam.Status.CLOSED
        if exam.end_at > now:
            exam.end_at = now
        exam.save(update_fields=["status", "end_at", "updated_at"])
        log_audit(
            actor=request.user,
            action="EXAM_CLOSED",
            target_type="Exam",
            target_id=exam.id,
            request=request,
        )
        return Response(ExamSerializer(exam, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="evaluate")
    def evaluate(self, request, pk=None):
        exam = self.get_object()
        evaluated_count = 0
        for att in exam.attempts.all():
            evaluate_attempt(att)
            att.status = ExamAttempt.Status.EVALUATED
            att.save(update_fields=["status"])
            evaluated_count += 1
        exam.status = Exam.Status.EVALUATED
        exam.save(update_fields=["status", "updated_at"])
        log_audit(
            actor=request.user,
            action="EXAM_EVALUATED",
            target_type="Exam",
            target_id=exam.id,
            details={"evaluated_attempts": evaluated_count},
            request=request,
        )
        return Response({"status": exam.status, "evaluated_attempts": evaluated_count})

    @action(detail=True, methods=["post"], url_path="release-results")
    def release_results(self, request, pk=None):
        return self._transition_status(request, Exam.Status.RELEASED, "EXAM_RESULTS_RELEASED")

    @action(detail=True, methods=["post"], url_path="start")
    def start(self, request, pk=None):
        exam = self.get_object()
        eligible, reason = is_student_eligible(exam, request.user)
        if not eligible:
            return Response({"detail": reason}, status=status.HTTP_403_FORBIDDEN)

        desktop_ok, desktop_reason = is_desktop_request(request)
        if not desktop_ok:
            return Response({"detail": desktop_reason}, status=status.HTTP_403_FORBIDDEN)

        if exam.security_mode == Exam.SecurityMode.SEB:
            seb_ok, seb_reason = is_seb_request(request)
            if not seb_ok:
                return Response(
                    {
                        "detail": seb_reason,
                        "seb_required": True,
                        "seb_config_url": f"/api/exams/{exam.id}/seb-config/",
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        now = timezone.now()

        # Check for existing in-progress attempt
        active_attempt = ExamAttempt.objects.filter(
            exam=exam,
            student=request.user,
            status=ExamAttempt.Status.IN_PROGRESS,
        ).first()

        if active_attempt is not None:
            if now > active_attempt.server_deadline:
                finalize_attempt(active_attempt, auto=True, reason="timer_expired")
            else:
                incoming_token = (
                    request.headers.get("X-Exam-Session")
                    or request.data.get("session_token")
                    or ""
                )
                if incoming_token and active_attempt.session_token and incoming_token != active_attempt.session_token:
                    ExamViolationEvent.objects.create(
                        attempt=active_attempt,
                        event_type=ExamViolationEvent.EventType.DUPLICATE_SESSION,
                        strike_number=0,
                        details={"reason": "Mismatched session token on start"},
                    )
                    active_attempt.is_flagged = True
                    active_attempt.save(update_fields=["is_flagged"])
                    return Response(
                        {"detail": "Duplicate active session detected for this exam."},
                        status=status.HTTP_409_CONFLICT,
                    )
                remaining = max(0, int((active_attempt.server_deadline - now).total_seconds()))
                return Response(
                    {
                        "attempt_id": active_attempt.id,
                        "session_token": active_attempt.session_token,
                        "server_deadline": active_attempt.server_deadline,
                        "remaining_seconds": remaining,
                        "status": active_attempt.status,
                        "resumed": True,
                    }
                )

        existing_count = ExamAttempt.objects.filter(exam=exam, student=request.user).count()
        if existing_count >= exam.max_attempts:
            return Response(
                {"detail": f"Maximum attempts ({exam.max_attempts}) reached for this exam."},
                status=status.HTTP_403_FORBIDDEN,
            )

        server_deadline = min(now + timedelta(minutes=exam.duration_minutes), exam.end_at)
        q_order, opt_order = build_attempt_question_order(exam)
        session_token = generate_session_token()

        attempt = ExamAttempt.objects.create(
            exam=exam,
            student=request.user,
            attempt_number=existing_count + 1,
            server_deadline=server_deadline,
            status=ExamAttempt.Status.IN_PROGRESS,
            question_order=q_order,
            option_order=opt_order,
            session_token=session_token,
        )
        remaining = max(0, int((server_deadline - now).total_seconds()))
        return Response(
            {
                "attempt_id": attempt.id,
                "session_token": attempt.session_token,
                "server_deadline": attempt.server_deadline,
                "remaining_seconds": remaining,
                "status": attempt.status,
                "resumed": False,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get"], url_path="leaderboard")
    def leaderboard(self, request, pk=None):
        exam = self.get_object()
        now = timezone.now()
        if is_student(request.user):
            if not exam.leaderboard_visible:
                return Response(
                    {"detail": "Leaderboard is disabled for this exam."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            ended = now > exam.end_at or exam.status in {
                Exam.Status.CLOSED,
                Exam.Status.EVALUATED,
                Exam.Status.RELEASED,
            }
            if not ended:
                return Response(
                    {"detail": "Leaderboard will be visible after the exam ends."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        rows = get_exam_leaderboard(exam, requesting_user=request.user)
        return Response({"exam_id": exam.id, "title": exam.title, "entries": rows})

    @action(detail=True, methods=["get"], url_path="report")
    def report(self, request, pk=None):
        exam = self.get_object()
        attempts = list(
            exam.attempts.select_related("student", "student__student_profile")
            .prefetch_related("answers", "violations")
            .order_by("-total_score", "submitted_at")
        )
        exam_questions = list(
            exam.exam_questions.select_related("question").order_by("order", "id")
        )

        attempt_rows = []
        for att in attempts:
            profile = getattr(att.student, "student_profile", None)
            ans_map = {a.question_id: a for a in att.answers.all()}
            per_question = []
            for eq in exam_questions:
                ans = ans_map.get(eq.question_id)
                per_question.append(
                    {
                        "question_id": eq.question_id,
                        "title": eq.question.title,
                        "question_type": eq.question.question_type,
                        "max_marks": float(eq.effective_marks()),
                        "score": float(ans.score) if ans else 0.0,
                        "is_saved": ans.is_saved if ans else False,
                    }
                )
            detected_events = ExamViolationEventSerializer(att.violations.all(), many=True).data
            attempt_rows.append(
                {
                    "attempt_id": att.id,
                    "student_id": att.student_id,
                    "student_name": att.student.full_name,
                    "reg_no": profile.reg_no if profile else att.student.login_id,
                    "status": att.status,
                    "started_at": att.started_at,
                    "submitted_at": att.submitted_at,
                    "submit_reason": att.submit_reason,
                    "is_flagged": att.is_flagged,
                    "total_score": float(att.total_score),
                    "coding_score": float(att.coding_score),
                    "mcq_score": float(att.mcq_score),
                    "lab_manual_marks": float(att.lab_manual_marks),
                    "viva_marks": float(att.viva_marks),
                    "practical_marks": float(att.practical_marks),
                    "per_question": per_question,
                    "detected_events": detected_events,
                }
            )

        return Response(
            {
                "exam": {
                    "id": exam.id,
                    "title": exam.title,
                    "exam_type": exam.exam_type,
                    "status": exam.status,
                    "total_marks": float(exam.total_marks),
                    "start_at": exam.start_at,
                    "end_at": exam.end_at,
                },
                "events_label": "Detected Browser Events",
                "total_attempts": len(attempt_rows),
                "attempts": attempt_rows,
            }
        )

    @action(detail=True, methods=["get"], url_path="seb-config")
    def seb_config(self, request, pk=None):
        """Generate downloadable .seb XML/plist configuration for SEB-mode exams."""
        exam = self.get_object()
        if exam.security_mode != Exam.SecurityMode.SEB:
            return Response(
                {"detail": "SEB configuration is only available for exams with security_mode='seb'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        xml_content = build_seb_config_xml(exam)
        response = HttpResponse(xml_content, content_type="application/seb")
        response["Content-Disposition"] = f'attachment; filename="exam-{exam.id}.seb"'
        return response


class AttemptStateView(APIView):
    """GET /api/exams/attempts/<attempt_id>/state/"""

    permission_classes = [IsAuthenticated]

    def get(self, request, attempt_id: int):
        attempt = _get_attempt_for_student_or_staff(attempt_id, request.user)
        now = timezone.now()

        if attempt.status == ExamAttempt.Status.IN_PROGRESS and now > attempt.server_deadline:
            finalize_attempt(attempt, auto=True, reason="timer_expired")

        exam = attempt.exam
        eq_qs = exam.exam_questions.select_related(
            "question",
            "question__coding_detail",
            "question__mcq_detail",
            "section",
        ).prefetch_related("question__test_cases")
        eq_by_qid = {eq.question_id: eq for eq in eq_qs}

        ordered_eqs = []
        if attempt.question_order:
            for qid in attempt.question_order:
                if qid in eq_by_qid:
                    ordered_eqs.append(eq_by_qid[qid])
        else:
            ordered_eqs = list(eq_qs.order_by("section__order", "order", "id"))

        questions_data = StudentExamQuestionSerializer(ordered_eqs, many=True).data

        # Apply randomized option order if present
        if attempt.option_order:
            for q_item in questions_data:
                qid_str = str(q_item["question"])
                order_ids = attempt.option_order.get(qid_str)
                mcq = q_item.get("question_detail", {}).get("mcq_detail")
                if order_ids and mcq and isinstance(mcq.get("options"), list):
                    opt_map = {
                        str(opt.get("id", idx)) if isinstance(opt, dict) else str(opt): opt
                        for idx, opt in enumerate(mcq["options"])
                    }
                    mcq["options"] = [opt_map[oid] for oid in order_ids if oid in opt_map]

        answers_data = StudentExamAnswerSerializer(attempt.answers.all(), many=True).data
        remaining = (
            max(0, int((attempt.server_deadline - now).total_seconds()))
            if attempt.status == ExamAttempt.Status.IN_PROGRESS
            else 0
        )
        strike_count = attempt.violations.filter(
            event_type=ExamViolationEvent.EventType.FULLSCREEN_EXIT
        ).count()

        return Response(
            {
                "attempt": {
                    "id": attempt.id,
                    "exam_id": exam.id,
                    "status": attempt.status,
                    "started_at": attempt.started_at,
                    "server_deadline": attempt.server_deadline,
                    "remaining_seconds": remaining,
                    "strike_count": strike_count,
                    "is_flagged": attempt.is_flagged,
                },
                "exam": {
                    "id": exam.id,
                    "title": exam.title,
                    "instructions": exam.instructions,
                    "exam_type": exam.exam_type,
                    "duration_minutes": exam.duration_minutes,
                    "negative_marking": exam.negative_marking,
                    "allowed_languages": exam.allowed_languages,
                    "security_mode": exam.security_mode,
                    "sections": ExamBlueprintSectionSerializer(exam.sections.all(), many=True).data,
                },
                "questions": questions_data,
                "answers": answers_data,
            }
        )


class AttemptAutosaveView(APIView):
    """POST /api/exams/attempts/<attempt_id>/autosave/"""

    permission_classes = [IsAuthenticated]

    def post(self, request, attempt_id: int):
        attempt = _get_attempt_for_student_or_staff(attempt_id, request.user, student_only=True)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response(
                {"detail": "Attempt is already submitted.", "status": attempt.status},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        if now > attempt.server_deadline:
            attempt.is_flagged = True
            attempt.save(update_fields=["is_flagged"])
            finalize_attempt(attempt, auto=True, reason="late_disconnect")
            return Response(
                {
                    "detail": "Server deadline expired. Attempt has been auto-submitted.",
                    "status": attempt.status,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        question_id = request.data.get("question_id") or request.data.get("question")
        if not question_id:
            return Response({"detail": "question_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        eq = get_object_or_404(ExamQuestion, exam=attempt.exam, question_id=question_id)
        answer, _ = ExamAnswer.objects.get_or_create(
            attempt=attempt,
            question=eq.question,
        )

        if "mcq_selected" in request.data:
            answer.mcq_selected = request.data.get("mcq_selected") or []
        if "code_draft" in request.data:
            answer.code_draft = request.data.get("code_draft") or ""
        if "language" in request.data:
            answer.language = request.data.get("language") or "python"
        if "is_marked_for_review" in request.data:
            answer.is_marked_for_review = bool(request.data.get("is_marked_for_review"))
        answer.is_saved = True
        answer.save()

        remaining = max(0, int((attempt.server_deadline - now).total_seconds()))
        return Response(
            {
                "answer": StudentExamAnswerSerializer(answer).data,
                "remaining_seconds": remaining,
            }
        )


class AttemptCodeActionView(APIView):
    """POST /api/exams/attempts/<attempt_id>/run-code/ or submit-code/"""

    permission_classes = [IsAuthenticated]
    include_hidden: bool = False

    def post(self, request, attempt_id: int):
        attempt = _get_attempt_for_student_or_staff(attempt_id, request.user, student_only=True)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response(
                {"detail": "Attempt is already submitted."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        if now > attempt.server_deadline:
            finalize_attempt(attempt, auto=True, reason="timer_expired")
            return Response(
                {"detail": "Server deadline expired. Attempt auto-submitted."},
                status=status.HTTP_403_FORBIDDEN,
            )

        question_id = request.data.get("question_id") or request.data.get("question")
        language = (request.data.get("language") or "python").strip().lower()
        source_code = request.data.get("source_code") or ""

        if not question_id:
            return Response({"detail": "question_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not source_code.strip():
            return Response({"detail": "source_code is required."}, status=status.HTTP_400_BAD_REQUEST)

        eq = get_object_or_404(
            ExamQuestion.objects.select_related("question", "question__coding_detail"),
            exam=attempt.exam,
            question_id=question_id,
        )
        question = eq.question
        if question.question_type != Question.QuestionType.CODING:
            return Response({"detail": "Question is not a coding question."}, status=status.HTTP_400_BAD_REQUEST)

        coding_detail = getattr(question, "coding_detail", None)
        allowed_langs = (
            (coding_detail.allowed_languages if coding_detail and coding_detail.allowed_languages else None)
            or attempt.exam.allowed_languages
            or ["c", "cpp", "java", "python"]
        )
        if language not in [str(l).lower() for l in allowed_langs]:
            return Response(
                {"detail": f"Language '{language}' is not allowed for this question."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tc_qs = question.test_cases.order_by("order", "id")
        if not self.include_hidden:
            tc_qs = tc_qs.filter(is_hidden=False)

        test_cases_payload = [
            {
                "id": tc.id,
                "input_data": tc.input_data,
                "expected_output": tc.expected_output,
                "is_hidden": tc.is_hidden,
                "weight": float(tc.weight),
            }
            for tc in tc_qs
        ]

        submission = CodeSubmission.objects.create(
            student=request.user,
            question_id=question.id,
            attempt_id=attempt.id,
            language=language,
            source_code=source_code,
            is_practice=False,
        )

        max_marks = float(eq.effective_marks())
        time_limit_ms = coding_detail.time_limit_ms if coding_detail else 2000
        memory_limit_kb = coding_detail.memory_limit_kb if coding_detail else 262144

        submission = evaluate_submission_against_testcases(
            submission=submission,
            test_cases=test_cases_payload,
            max_marks=max_marks,
            time_limit_ms=time_limit_ms,
            memory_limit_kb=memory_limit_kb,
        )

        # Save draft & score on Submit
        if self.include_hidden:
            answer, _ = ExamAnswer.objects.get_or_create(attempt=attempt, question=question)
            answer.code_draft = source_code
            answer.language = language
            answer.is_saved = True
            new_score = Decimal(str(submission.score))
            if new_score > answer.score:
                answer.score = new_score
            answer.save()

        # Return ONLY public test details to student
        results_qs = submission.test_results.all().order_by("id")
        if not self.include_hidden:
            results_qs = results_qs.filter(is_hidden=False)

        return Response(
            {
                "submission_id": submission.id,
                "status": submission.status,
                "passed_tests": submission.passed_tests,
                "total_tests": submission.total_tests,
                "score": float(submission.score) if self.include_hidden else None,
                "execution_time_ms": submission.execution_time_ms,
                "compile_output": submission.compile_output,
                "stderr": submission.stderr,
                "test_results": TestCaseResultPublicSerializer(results_qs, many=True).data,
            }
        )


class AttemptViolationView(APIView):
    """POST /api/exams/attempts/<attempt_id>/violation/"""

    permission_classes = [IsAuthenticated]

    def post(self, request, attempt_id: int):
        attempt = _get_attempt_for_student_or_staff(attempt_id, request.user, student_only=True)
        event_type = request.data.get("event_type")
        if event_type not in dict(ExamViolationEvent.EventType.choices):
            return Response({"detail": "Invalid event_type."}, status=status.HTTP_400_BAD_REQUEST)

        details = request.data.get("details") or {}
        strike_number = 0
        action_taken = "logged"

        if event_type == ExamViolationEvent.EventType.FULLSCREEN_EXIT:
            prev_strikes = attempt.violations.filter(
                event_type=ExamViolationEvent.EventType.FULLSCREEN_EXIT
            ).count()
            strike_number = prev_strikes + 1
            if strike_number == 1:
                action_taken = "warning"
            elif strike_number == 2:
                action_taken = "final_warning"
                attempt.is_flagged = True
                attempt.save(update_fields=["is_flagged"])
            else:
                action_taken = "auto_submitted"
                attempt.is_flagged = True
                attempt.save(update_fields=["is_flagged"])
        elif event_type in {
            ExamViolationEvent.EventType.DEVTOOLS,
            ExamViolationEvent.EventType.DUPLICATE_SESSION,
        }:
            attempt.is_flagged = True
            attempt.save(update_fields=["is_flagged"])

        event = ExamViolationEvent.objects.create(
            attempt=attempt,
            event_type=event_type,
            strike_number=strike_number,
            details=details,
        )

        if action_taken == "auto_submitted" and attempt.status == ExamAttempt.Status.IN_PROGRESS:
            finalize_attempt(attempt, auto=True, reason="fullscreen_3_strikes")

        return Response(
            {
                "event": ExamViolationEventSerializer(event).data,
                "strike_count": strike_number,
                "action": action_taken,
                "attempt_status": attempt.status,
            },
            status=status.HTTP_201_CREATED,
        )


class AttemptSubmitView(APIView):
    """POST /api/exams/attempts/<attempt_id>/submit/"""

    permission_classes = [IsAuthenticated]

    def post(self, request, attempt_id: int):
        attempt = _get_attempt_for_student_or_staff(attempt_id, request.user, student_only=True)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response(
                {
                    "attempt_id": attempt.id,
                    "status": attempt.status,
                    "submitted_at": attempt.submitted_at,
                }
            )
        attempt = finalize_attempt(attempt, auto=False, reason="manual")
        return Response(
            {
                "attempt_id": attempt.id,
                "status": attempt.status,
                "submitted_at": attempt.submitted_at,
                "total_score": float(attempt.total_score) if attempt.exam.result_published else None,
            }
        )


class AttemptLabMarksView(APIView):
    """PATCH /api/exams/attempts/<attempt_id>/lab-marks/"""

    permission_classes = [IsTeacherOrAbove]

    def patch(self, request, attempt_id: int):
        attempt = get_object_or_404(ExamAttempt.objects.select_related("exam"), pk=attempt_id)
        serializer = LabMarksSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if "lab_manual_marks" in data:
            attempt.lab_manual_marks = data["lab_manual_marks"]
        if "viva_marks" in data:
            attempt.viva_marks = data["viva_marks"]
        if "practical_marks" in data:
            attempt.practical_marks = data["practical_marks"]
        attempt.save(update_fields=["lab_manual_marks", "viva_marks", "practical_marks"])

        attempt = evaluate_attempt(attempt)
        log_audit(
            actor=request.user,
            action="LAB_MARKS_UPDATED",
            target_type="ExamAttempt",
            target_id=attempt.id,
            details={
                "lab_manual_marks": float(attempt.lab_manual_marks),
                "viva_marks": float(attempt.viva_marks),
                "practical_marks": float(attempt.practical_marks),
                "total_score": float(attempt.total_score),
            },
            request=request,
        )
        return Response(ExamAttemptSerializer(attempt).data)
