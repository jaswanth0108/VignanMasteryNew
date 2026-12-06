import hashlib
import random
import re
import uuid
from decimal import Decimal
from xml.sax.saxutils import escape

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from accounts.models import User
from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamQuestion,
    ExamViolationEvent,
)
from institution.models import SystemConfig
from questionbank.models import Question

MOBILE_UA_RE = re.compile(
    r"(android|iphone|ipad|ipod|mobile|windows phone|blackberry|opera mini)",
    re.IGNORECASE,
)


def is_desktop_request(request) -> tuple[bool, str]:
    """Verify the exam start request originates from a desktop browser."""
    device_check = (request.headers.get("X-Device-Check") or "").strip().lower()
    if device_check in {"mobile", "tablet", "false", "0"}:
        return False, "Exams can only be started on a desktop or laptop browser."
    user_agent = request.META.get("HTTP_USER_AGENT") or ""
    if MOBILE_UA_RE.search(user_agent) and device_check != "desktop":
        return False, "Mobile or tablet browsers are not permitted for taking exams."
    return True, ""


def is_seb_request(request) -> tuple[bool, str]:
    """Verify Safe Exam Browser request header or User-Agent for SEB-mode exams."""
    req_hash = (request.headers.get("X-SafeExamBrowser-RequestHash") or "").strip()
    user_agent = request.META.get("HTTP_USER_AGENT") or ""
    if req_hash or "safeexambrowser" in user_agent.lower():
        return True, ""
    return (
        False,
        "This exam requires Safe Exam Browser (SEB). Download the .seb configuration file "
        "and launch the exam inside Safe Exam Browser.",
    )


def build_seb_config_xml(exam: Exam) -> str:
    """Generate a Safe Exam Browser (.seb) XML plist configuration for the given exam."""
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:3000").rstrip("/")
    start_url = escape(f"{frontend_url}/exams/{exam.id}")
    exam_key = hashlib.sha256(f"vignan-seb-{exam.id}-{settings.SECRET_KEY}".encode("utf-8")).hexdigest()
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
        '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
        '<plist version="1.0">\n'
        "<dict>\n"
        "    <key>startURL</key>\n"
        f"    <string>{start_url}</string>\n"
        "    <key>examSessionClearCookiesOnStart</key>\n"
        "    <true/>\n"
        "    <key>allowQuit</key>\n"
        "    <false/>\n"
        "    <key>enableBrowserWindowToolbar</key>\n"
        "    <false/>\n"
        "    <key>showTaskBar</key>\n"
        "    <false/>\n"
        "    <key>allowSwitchToApplications</key>\n"
        "    <false/>\n"
        "    <key>sendBrowserExamKey</key>\n"
        "    <true/>\n"
        "    <key>browserExamKey</key>\n"
        f"    <string>{exam_key}</string>\n"
        "</dict>\n"
        "</plist>\n"
    )


def is_student_eligible(exam: Exam, user) -> tuple[bool, str]:
    """Check whether a student is eligible to start or resume this exam."""
    if not user or not getattr(user, "is_authenticated", False):
        return False, "Authentication required."
    if getattr(user, "role", None) != User.Role.STUDENT:
        return False, "Only students can start exam attempts."
    if exam.status != Exam.Status.PUBLISHED:
        return False, f"Exam is not currently open (status: {exam.status})."

    now = timezone.now()
    if now < exam.start_at:
        return False, "Exam has not started yet."
    if now > exam.end_at:
        return False, "Exam window has already ended."

    profile = getattr(user, "student_profile", None)
    if profile is not None:
        if exam.department_id and profile.department_id != exam.department_id:
            return False, "This exam is restricted to another department."
        if exam.year_of_study and profile.class_group_id:
            if profile.class_group.year_of_study != exam.year_of_study:
                return False, "This exam is restricted to another year of study."
        if exam.section and profile.class_group_id:
            if profile.class_group.section.strip().lower() != exam.section.strip().lower():
                return False, "This exam is restricted to another section."

    return True, ""


def build_attempt_question_order(exam: Exam) -> tuple[list[int], dict]:
    """Return ordered question IDs (and optional randomized option IDs per MCQ)."""
    exam_questions = list(
        exam.exam_questions.select_related("question", "question__mcq_detail", "section").order_by(
            "section__order", "order", "id"
        )
    )
    q_ids = [eq.question_id for eq in exam_questions]
    if exam.randomize_questions:
        random.shuffle(q_ids)

    option_order: dict[str, list[str]] = {}
    if exam.randomize_options:
        for eq in exam_questions:
            q = eq.question
            if q.question_type in {Question.QuestionType.MCQ_SINGLE, Question.QuestionType.MCQ_MULTI}:
                detail = getattr(q, "mcq_detail", None)
                if detail and isinstance(detail.options, list):
                    opt_ids = [
                        str(opt.get("id", idx)) if isinstance(opt, dict) else str(opt)
                        for idx, opt in enumerate(detail.options)
                    ]
                    random.shuffle(opt_ids)
                    option_order[str(q.id)] = opt_ids

    return q_ids, option_order


def generate_session_token() -> str:
    return uuid.uuid4().hex


def evaluate_mcq_answer(exam: Exam, exam_question: ExamQuestion, answer: ExamAnswer) -> Decimal:
    """Grade a single or multi-select MCQ answer with optional negative marking."""
    question = exam_question.question
    max_marks = Decimal(str(exam_question.effective_marks()))
    selected = {str(x) for x in (answer.mcq_selected or []) if str(x) != ""}
    if not selected:
        return Decimal("0.00")

    detail = getattr(question, "mcq_detail", None)
    correct = (
        {str(x) for x in (detail.correct_answers or []) if str(x) != ""}
        if detail
        else set()
    )

    if selected == correct:
        return max_marks
    if exam.negative_marking and question.negative_marks and question.negative_marks > 0:
        return -Decimal(str(question.negative_marks))
    return Decimal("0.00")


@transaction.atomic
def evaluate_attempt(attempt: ExamAttempt) -> ExamAttempt:
    """Compute MCQ, coding, and total scores for an attempt."""
    exam = attempt.exam
    eq_map = {
        eq.question_id: eq
        for eq in exam.exam_questions.select_related("question", "question__mcq_detail")
    }
    answers = list(attempt.answers.select_related("question", "question__mcq_detail"))

    mcq_total = Decimal("0.00")
    coding_total = Decimal("0.00")
    has_coding_answer = False

    for ans in answers:
        q = ans.question
        eq = eq_map.get(q.id)
        if q.question_type in {Question.QuestionType.MCQ_SINGLE, Question.QuestionType.MCQ_MULTI}:
            if eq is not None:
                ans.score = evaluate_mcq_answer(exam, eq, ans)
                ans.save(update_fields=["score"])
            mcq_total += Decimal(str(ans.score))
        elif q.question_type == Question.QuestionType.CODING:
            has_coding_answer = True
            if (ans.score is None or Decimal(str(ans.score)) == 0) and (ans.code_draft or "").strip() and eq is not None:
                from judge.models import CodeSubmission
                from judge.services import evaluate_submission_against_testcases

                tc_qs = q.test_cases.order_by("order", "id")
                tc_payload = [
                    {
                        "id": tc.id,
                        "input_data": tc.input_data,
                        "expected_output": tc.expected_output,
                        "is_hidden": tc.is_hidden,
                        "weight": float(tc.weight),
                    }
                    for tc in tc_qs
                ]
                if tc_payload:
                    coding_detail = getattr(q, "coding_detail", None)
                    sub = CodeSubmission.objects.create(
                        student=attempt.student,
                        question_id=q.id,
                        attempt_id=attempt.id,
                        language=(ans.language or "python").strip().lower(),
                        source_code=ans.code_draft,
                        is_practice=False,
                    )
                    sub = evaluate_submission_against_testcases(
                        submission=sub,
                        test_cases=tc_payload,
                        max_marks=float(eq.effective_marks()),
                        time_limit_ms=coding_detail.time_limit_ms if coding_detail else 2000,
                        memory_limit_kb=coding_detail.memory_limit_kb if coding_detail else 262144,
                    )
                    ans.score = Decimal(str(sub.score))
                    ans.save(update_fields=["score"])
            coding_total += Decimal(str(ans.score))

    attempt.mcq_score = mcq_total
    if has_coding_answer:
        attempt.coding_score = coding_total
    attempt.total_score = (
        attempt.mcq_score
        + Decimal(str(attempt.coding_score or 0))
        + Decimal(str(attempt.lab_manual_marks or 0))
        + Decimal(str(attempt.viva_marks or 0))
        + Decimal(str(attempt.practical_marks or 0))
    )
    if attempt.status == ExamAttempt.Status.IN_PROGRESS:
        attempt.status = ExamAttempt.Status.SUBMITTED
        attempt.submitted_at = attempt.submitted_at or timezone.now()
    attempt.save(
        update_fields=[
            "mcq_score",
            "coding_score",
            "total_score",
            "status",
            "submitted_at",
        ]
    )
    return attempt


def finalize_attempt(
    attempt: ExamAttempt,
    *,
    auto: bool = False,
    reason: str = "manual",
) -> ExamAttempt:
    """Lock an attempt and evaluate its answers."""
    if attempt.status == ExamAttempt.Status.IN_PROGRESS:
        attempt.status = (
            ExamAttempt.Status.AUTO_SUBMITTED if auto else ExamAttempt.Status.SUBMITTED
        )
        attempt.submitted_at = timezone.now()
        attempt.submit_reason = reason
        attempt.save(update_fields=["status", "submitted_at", "submit_reason"])
    return evaluate_attempt(attempt)


def auto_submit_expired_attempts() -> int:
    """Auto-submit all in-progress attempts whose server_deadline has passed."""
    now = timezone.now()
    expired = ExamAttempt.objects.filter(
        status=ExamAttempt.Status.IN_PROGRESS,
        server_deadline__lt=now,
    ).select_related("exam")
    count = 0
    for attempt in expired:
        finalize_attempt(attempt, auto=True, reason="timer_expired")
        count += 1
    return count


def compute_coding_score_from_results(
    exam_question: ExamQuestion,
    test_results: list[dict],
) -> Decimal:
    """Compute weighted coding score from judge test case results."""
    max_marks = Decimal(str(exam_question.effective_marks()))
    if not test_results:
        return Decimal("0.00")

    total_weight = sum(Decimal(str(r.get("weight", 1))) for r in test_results)
    if total_weight <= 0:
        return Decimal("0.00")

    passed_weight = sum(
        Decimal(str(r.get("weight", 1))) for r in test_results if r.get("passed")
    )
    ratio = passed_weight / total_weight
    return (max_marks * ratio).quantize(Decimal("0.01"))


def get_exam_leaderboard(exam: Exam, requesting_user=None) -> list[dict]:
    """Build ranked leaderboard using SystemConfig tie-break policy."""
    config = SystemConfig.get_solo()
    tie_break = (config.leaderboard_tie_break or "earliest_submission").lower()

    attempts_qs = (
        ExamAttempt.objects.filter(
            exam=exam,
            status__in=[
                ExamAttempt.Status.SUBMITTED,
                ExamAttempt.Status.AUTO_SUBMITTED,
                ExamAttempt.Status.EVALUATED,
            ],
        )
        .select_related("student", "student__student_profile")
    )

    if tie_break == "highest_coding_then_earliest":
        attempts_qs = attempts_qs.order_by(
            "-total_score",
            "-coding_score",
            F("submitted_at").asc(nulls_last=True),
            "started_at",
        )
    else:
        # Default: higher total_score, higher coding_score, then earlier submitted_at
        attempts_qs = attempts_qs.order_by(
            "-total_score",
            "-coding_score",
            F("submitted_at").asc(nulls_last=True),
            "started_at",
        )

    # Keep best attempt per student
    seen_students: set[int] = set()
    rows: list[dict] = []
    for att in attempts_qs:
        if att.student_id in seen_students:
            continue
        seen_students.add(att.student_id)
        profile = getattr(att.student, "student_profile", None)
        rows.append(
            {
                "rank": len(rows) + 1,
                "student_id": att.student_id,
                "display_name": att.student.full_name,
                "reg_no": profile.reg_no if profile else att.student.login_id,
                "total_score": float(att.total_score),
                "coding_score": float(att.coding_score),
                "mcq_score": float(att.mcq_score),
                "submitted_at": att.submitted_at.isoformat() if att.submitted_at else None,
                "is_self": bool(requesting_user and att.student_id == requesting_user.id),
            }
        )

    if (
        requesting_user
        and getattr(requesting_user, "role", None) == User.Role.STUDENT
        and config.leaderboard_display_policy == "top_10_plus_self"
    ):
        top_10 = rows[:10]
        if not any(r["is_self"] for r in top_10):
            self_row = next((r for r in rows if r["is_self"]), None)
            if self_row is not None:
                top_10.append(self_row)
        return top_10

    return rows
