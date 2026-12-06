import io
from collections import defaultdict
from decimal import Decimal
from typing import Any

from django.conf import settings
from django.db.models import Avg, Count, Q
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from academics.models import ClassGroup, StudentProfile, TeacherProfile
from accounts.models import User
from accounts.permissions import get_teacher_assigned_class_ids, get_user_department
from audit.models import AuditLog
from calendar.models import CalendarEvent
from exams.models import Exam, ExamAttempt, ExamViolationEvent
from feedback.models import FeedbackEntry
from institution.models import Department, SystemConfig
from judge.models import CodeSubmission
from notifications.models import Announcement, Notification
from questionbank.models import Question
from reports.models import ReportJob

DEMO_HEADER = "DEMO DATA - Vignan Institute of Information Technology (Autonomous)"


def _to_float(value: Any) -> float:
    if value is None:
        return 0.0
    return round(float(value), 2)


def _get_student_attendance_info(student_user: User, config: SystemConfig) -> dict[str, Any]:
    """Return latest AttendanceRecord (syncing from active provider if absent) for consistency."""
    from attendance.models import AttendanceRecord
    from attendance.providers import get_attendance_provider

    profile = getattr(student_user, "student_profile", None)
    if profile is not None:
        latest = AttendanceRecord.objects.filter(student=profile).order_by("-synced_at").first()
        if latest is not None:
            pct = round(float(latest.overall_pct), 2)
            return {
                "percentage": pct,
                "is_demo": latest.is_demo,
                "provider": latest.provider,
                "label": f"{'DEMO DATA' if latest.is_demo else 'LIVE TRACKER'} ({pct}%)",
            }
        try:
            provider = get_attendance_provider()
            payload = provider.fetch_student_attendance(profile.reg_no)
            rec = AttendanceRecord.objects.create(
                student=profile,
                reg_no=payload.get("verified_reg_no") or profile.reg_no,
                provider=payload.get("provider", provider.name),
                is_demo=bool(payload.get("is_demo", False)),
                overall_pct=float(payload.get("overall_pct", 0.0)),
                attended=int(payload.get("attended", 0)),
                held=int(payload.get("held", 0)),
                skippable=int(payload.get("skippable", 0)),
                subject_wise=payload.get("subject_wise", []),
                daily_history=payload.get("daily_history", []),
                period_wise=payload.get("period_wise", []),
                synced_at=timezone.now(),
            )
            pct = round(float(rec.overall_pct), 2)
            return {
                "percentage": pct,
                "is_demo": rec.is_demo,
                "provider": rec.provider,
                "label": f"{'DEMO DATA' if rec.is_demo else 'LIVE TRACKER'} ({pct}%)",
            }
        except Exception:
            pass

    seed = sum(ord(ch) for ch in (student_user.login_id or "student"))
    pct = round(76.0 + (seed % 21) + ((seed % 7) * 0.1), 1)
    return {
        "percentage": pct,
        "is_demo": True,
        "provider": config.attendance_provider,
        "label": f"DEMO DATA ({pct}%)",
    }


def build_student_summary(student_user: User) -> dict[str, Any]:
    """Build student summary containing ONLY released/approved exam results."""
    config = SystemConfig.get_solo()
    profile = getattr(student_user, "student_profile", None)
    dept = profile.department if profile else None
    cg = profile.class_group if profile else None

    released_attempts = (
        ExamAttempt.objects.filter(
            student=student_user,
        )
        .filter(Q(exam__result_published=True) | Q(exam__status=Exam.Status.RELEASED))
        .select_related("exam", "exam__subject", "exam__department")
        .order_by("-submitted_at", "-started_at", "-id")
    )

    results: list[dict[str, Any]] = []
    contest_results: list[dict[str, Any]] = []
    subject_buckets: dict[str, dict[str, Any]] = {}

    total_score_sum = 0.0
    total_marks_sum = 0.0
    coding_sum = 0.0
    mcq_sum = 0.0
    lab_sum = 0.0
    viva_sum = 0.0
    practical_sum = 0.0

    for att in released_attempts:
        exam = att.exam
        max_marks = _to_float(exam.total_marks)
        score = _to_float(att.total_score)
        pct = round((score / max_marks) * 100.0, 2) if max_marks > 0 else 0.0

        subj_code = exam.subject.code if exam.subject else "GENERAL"
        subj_name = exam.subject.name if exam.subject else "General / Contest"

        row = {
            "exam_id": exam.id,
            "exam_title": exam.title,
            "exam_type": exam.exam_type,
            "subject_code": subj_code,
            "subject_name": subj_name,
            "attempt_id": att.id,
            "attempt_status": att.status,
            "total_marks": max_marks,
            "total_score": score,
            "percentage": pct,
            "coding_score": _to_float(att.coding_score),
            "mcq_score": _to_float(att.mcq_score),
            "lab_manual_marks": _to_float(att.lab_manual_marks),
            "viva_marks": _to_float(att.viva_marks),
            "practical_marks": _to_float(att.practical_marks),
            "submitted_at": att.submitted_at.isoformat() if att.submitted_at else None,
        }
        results.append(row)

        total_score_sum += score
        total_marks_sum += max_marks
        coding_sum += row["coding_score"]
        mcq_sum += row["mcq_score"]
        lab_sum += row["lab_manual_marks"]
        viva_sum += row["viva_marks"]
        practical_sum += row["practical_marks"]

        if exam.exam_type == Exam.ExamType.TIMED_CONTEST:
            contest_results.append(row)

        bucket = subject_buckets.setdefault(
            subj_code,
            {
                "subject_code": subj_code,
                "subject_name": subj_name,
                "exams_count": 0,
                "total_score": 0.0,
                "total_marks": 0.0,
            },
        )
        bucket["exams_count"] += 1
        bucket["total_score"] = round(bucket["total_score"] + score, 2)
        bucket["total_marks"] = round(bucket["total_marks"] + max_marks, 2)

    subject_summary = []
    for bucket in subject_buckets.values():
        m = bucket["total_marks"]
        bucket["percentage"] = round((bucket["total_score"] / m) * 100.0, 2) if m > 0 else 0.0
        subject_summary.append(bucket)

    overall_pct = (
        round((total_score_sum / total_marks_sum) * 100.0, 2) if total_marks_sum > 0 else 0.0
    )

    contest_scores = [c["total_score"] for c in contest_results]
    contest_performance = {
        "contests_participated": len(contest_results),
        "best_score": max(contest_scores) if contest_scores else 0.0,
        "average_score": round(sum(contest_scores) / len(contest_scores), 2)
        if contest_scores
        else 0.0,
        "contests": contest_results,
    }

    attendance_info = _get_student_attendance_info(student_user, config)

    return {
        "demo_label": DEMO_HEADER,
        "college_name": config.college_name,
        "generated_at": timezone.now().isoformat(),
        "student": {
            "id": student_user.id,
            "login_id": student_user.login_id,
            "full_name": student_user.full_name,
            "email": student_user.email,
            "reg_no": profile.reg_no if profile else student_user.login_id,
            "department_code": dept.code if dept else "",
            "department_name": dept.name if dept else "",
            "class_group_id": cg.id if cg else None,
            "class_group_name": cg.name if cg else "",
            "section": cg.section if cg else "",
            "year_of_study": cg.year_of_study if cg else None,
            "status": profile.status if profile else "ACTIVE",
        },
        "attendance": attendance_info,
        "overall": {
            "exams_completed": len(results),
            "total_score": round(total_score_sum, 2),
            "total_marks": round(total_marks_sum, 2),
            "overall_percentage": overall_pct,
            "coding_score": round(coding_sum, 2),
            "mcq_score": round(mcq_sum, 2),
            "lab_manual_marks": round(lab_sum, 2),
            "viva_marks": round(viva_sum, 2),
            "practical_marks": round(practical_sum, 2),
        },
        "results": results,
        "subject_summary": subject_summary,
        "contest_performance": contest_performance,
    }


def _styled_table(data: list[list[Any]], col_widths=None, header_bg=colors.HexColor("#1e3a8a")) -> Table:
    table = Table(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), header_bg),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9),
                ("FONTSIZE", (0, 1), (-1, -1), 8),
                ("ALIGN", (0, 0), (-1, -1), "LEFT"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return table


def generate_student_report_card_pdf(student_user: User) -> bytes:
    """Render a clean PDF report card for a student using reportlab."""
    summary = build_student_summary(student_user)
    student = summary["student"]
    overall = summary["overall"]
    attendance = summary["attendance"]

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, title=f"Report Card - {student['reg_no']}")
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"<b>{DEMO_HEADER}</b>", styles["Title"]),
        Paragraph("Official Student Performance Report Card (Released Results Only)", styles["Heading2"]),
        Spacer(1, 8),
    ]

    info_rows = [
        ["Student Name", student["full_name"], "Reg. No", student["reg_no"]],
        ["Department", f"{student['department_code']} - {student['department_name']}", "Class / Section", student["class_group_name"] or "-"],
        ["Attendance (Demo)", f"{attendance['percentage']}% ({attendance['label']})", "Overall %", f"{overall['overall_percentage']}%"],
        ["Exams Released", str(overall["exams_completed"]), "Total Score", f"{overall['total_score']} / {overall['total_marks']}"],
    ]
    info_table = Table(info_rows, colWidths=[95, 175, 95, 145])
    info_table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#f1f5f9")),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.extend([info_table, Spacer(1, 14), Paragraph("Approved Exam Results", styles["Heading3"])])

    if summary["results"]:
        rows = [["Exam", "Type", "Subject", "Coding", "MCQ", "Lab/Viva/Prac", "Score", "%"]]
        for r in summary["results"]:
            lab_total = round(r["lab_manual_marks"] + r["viva_marks"] + r["practical_marks"], 2)
            rows.append(
                [
                    r["exam_title"][:28],
                    r["exam_type"],
                    r["subject_code"],
                    str(r["coding_score"]),
                    str(r["mcq_score"]),
                    str(lab_total),
                    f"{r['total_score']}/{r['total_marks']}",
                    f"{r['percentage']}%",
                ]
            )
        elements.append(_styled_table(rows, col_widths=[125, 60, 55, 45, 40, 70, 65, 45]))
    else:
        elements.append(Paragraph("No released exam results available yet.", styles["Normal"]))

    if summary["subject_summary"]:
        elements.extend([Spacer(1, 14), Paragraph("Subject-wise Summary", styles["Heading3"])])
        subj_rows = [["Subject Code", "Subject Name", "Exams", "Score", "Max Marks", "%"]]
        for s in summary["subject_summary"]:
            subj_rows.append(
                [
                    s["subject_code"],
                    s["subject_name"][:36],
                    str(s["exams_count"]),
                    str(s["total_score"]),
                    str(s["total_marks"]),
                    f"{s['percentage']}%",
                ]
            )
        elements.append(_styled_table(subj_rows, col_widths=[75, 195, 45, 60, 65, 55]))

    doc.build(elements)
    return buffer.getvalue()


def build_exam_analytics(
    exam: Exam,
    class_group_id: int | None = None,
    section: str | None = None,
    min_score: float | None = None,
    max_score: float | None = None,
) -> dict[str, Any]:
    """Compute comprehensive analytics for an exam with optional cohort/score filters."""
    attempts_qs = (
        ExamAttempt.objects.filter(exam=exam)
        .select_related("student", "student__student_profile", "student__student_profile__class_group")
        .prefetch_related("answers", "violations")
    )

    if class_group_id is not None:
        attempts_qs = attempts_qs.filter(student__student_profile__class_group_id=class_group_id)
    if section:
        attempts_qs = attempts_qs.filter(
            student__student_profile__class_group__section__iexact=section.strip()
        )
    if min_score is not None:
        attempts_qs = attempts_qs.filter(total_score__gte=Decimal(str(min_score)))
    if max_score is not None:
        attempts_qs = attempts_qs.filter(total_score__lte=Decimal(str(max_score)))

    attempts = list(attempts_qs)
    attempt_ids = [a.id for a in attempts]
    completed_statuses = {
        ExamAttempt.Status.SUBMITTED,
        ExamAttempt.Status.AUTO_SUBMITTED,
        ExamAttempt.Status.EVALUATED,
    }
    completed_attempts = [a for a in attempts if a.status in completed_statuses]

    # Eligible student count
    eligible_qs = StudentProfile.objects.filter(status=StudentProfile.Status.ACTIVE)
    if exam.department_id:
        eligible_qs = eligible_qs.filter(department_id=exam.department_id)
    if class_group_id is not None:
        eligible_qs = eligible_qs.filter(class_group_id=class_group_id)
    if section:
        eligible_qs = eligible_qs.filter(class_group__section__iexact=section.strip())
    eligible_count = eligible_qs.count()

    scores = [_to_float(a.total_score) for a in completed_attempts]
    exam_max = _to_float(exam.total_marks)
    pass_threshold = exam_max * 0.4 if exam_max > 0 else 0.0
    pass_count = sum(1 for s in scores if s >= pass_threshold)

    # Completion time (minutes)
    durations: list[float] = []
    for a in completed_attempts:
        if a.submitted_at and a.started_at:
            diff_min = max(0.0, (a.submitted_at - a.started_at).total_seconds() / 60.0)
            durations.append(round(diff_min, 2))

    # Per-question analysis & MCQ accuracy
    exam_questions = list(exam.exam_questions.select_related("question").order_by("order", "id"))
    per_question: list[dict[str, Any]] = []
    total_mcq_responses = 0
    correct_mcq_responses = 0

    for eq in exam_questions:
        q = eq.question
        q_scores: list[float] = []
        answered_count = 0
        is_mcq = q.question_type in {Question.QuestionType.MCQ_SINGLE, Question.QuestionType.MCQ_MULTI}
        for att in attempts:
            ans = next((a for a in att.answers.all() if a.question_id == q.id), None)
            has_answer = bool(
                ans and (ans.is_saved or ans.mcq_selected or (ans.code_draft and ans.code_draft.strip()))
            )
            if has_answer:
                answered_count += 1
                q_scores.append(_to_float(ans.score))
                if is_mcq:
                    total_mcq_responses += 1
                    if ans.score > 0:
                        correct_mcq_responses += 1
            else:
                q_scores.append(0.0)

        per_question.append(
            {
                "question_id": q.id,
                "title": q.title,
                "question_type": q.question_type,
                "max_marks": _to_float(eq.effective_marks()),
                "answered_count": answered_count,
                "unanswered_count": max(0, len(attempts) - answered_count),
                "avg_score": round(sum(q_scores) / len(q_scores), 2) if q_scores else 0.0,
                "max_score": max(q_scores) if q_scores else 0.0,
            }
        )

    # Test cases passed summary from Judge CodeSubmissions
    submissions = CodeSubmission.objects.filter(attempt_id__in=attempt_ids, is_practice=False)
    total_submissions = submissions.count()
    accepted_submissions = submissions.filter(status=CodeSubmission.Status.ACCEPTED).count()
    total_test_cases = sum(s.total_tests for s in submissions)
    passed_test_cases = sum(s.passed_tests for s in submissions)

    # Violations summary
    violations_qs = ExamViolationEvent.objects.filter(attempt_id__in=attempt_ids)
    violation_counts = dict(
        violations_qs.values("event_type").annotate(cnt=Count("id")).values_list("event_type", "cnt")
    )

    # Rankings (best completed attempt per student, ordered by total_score desc, coding_score desc, submitted_at asc)
    ranked_attempts = sorted(
        completed_attempts,
        key=lambda a: (
            -_to_float(a.total_score),
            -_to_float(a.coding_score),
            a.submitted_at or a.started_at,
        ),
    )
    seen_students: set[int] = set()
    rankings: list[dict[str, Any]] = []
    class_buckets: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"class_group_id": None, "class_group_name": "Unassigned", "section": "", "scores": []}
    )

    for att in ranked_attempts:
        if att.student_id in seen_students:
            continue
        seen_students.add(att.student_id)
        profile = getattr(att.student, "student_profile", None)
        cg = profile.class_group if profile else None
        cg_key = str(cg.id) if cg else "unassigned"
        class_buckets[cg_key]["class_group_id"] = cg.id if cg else None
        class_buckets[cg_key]["class_group_name"] = cg.name if cg else "Unassigned"
        class_buckets[cg_key]["section"] = cg.section if cg else ""
        class_buckets[cg_key]["scores"].append(_to_float(att.total_score))

        comp_min = None
        if att.submitted_at and att.started_at:
            comp_min = round(max(0.0, (att.submitted_at - att.started_at).total_seconds() / 60.0), 2)

        rankings.append(
            {
                "rank": len(rankings) + 1,
                "attempt_id": att.id,
                "student_id": att.student_id,
                "reg_no": profile.reg_no if profile else att.student.login_id,
                "student_name": att.student.full_name,
                "class_group_name": cg.name if cg else "",
                "section": cg.section if cg else "",
                "status": att.status,
                "total_score": _to_float(att.total_score),
                "coding_score": _to_float(att.coding_score),
                "mcq_score": _to_float(att.mcq_score),
                "lab_manual_marks": _to_float(att.lab_manual_marks),
                "viva_marks": _to_float(att.viva_marks),
                "practical_marks": _to_float(att.practical_marks),
                "completion_minutes": comp_min,
                "violations_count": att.violations.count(),
                "is_flagged": att.is_flagged,
            }
        )

    class_comparison = []
    for bucket in class_buckets.values():
        b_scores = bucket["scores"]
        class_comparison.append(
            {
                "class_group_id": bucket["class_group_id"],
                "class_group_name": bucket["class_group_name"],
                "section": bucket["section"],
                "students_count": len(b_scores),
                "avg_score": round(sum(b_scores) / len(b_scores), 2) if b_scores else 0.0,
                "max_score": max(b_scores) if b_scores else 0.0,
                "min_score": min(b_scores) if b_scores else 0.0,
            }
        )

    return {
        "demo_label": DEMO_HEADER,
        "generated_at": timezone.now().isoformat(),
        "exam": {
            "id": exam.id,
            "title": exam.title,
            "exam_type": exam.exam_type,
            "status": exam.status,
            "result_published": exam.result_published,
            "total_marks": exam_max,
            "department_code": exam.department.code if exam.department else None,
            "department_name": exam.department.name if exam.department else None,
            "subject_code": exam.subject.code if exam.subject else None,
            "subject_name": exam.subject.name if exam.subject else None,
            "start_at": exam.start_at.isoformat() if exam.start_at else None,
            "end_at": exam.end_at.isoformat() if exam.end_at else None,
        },
        "filters": {
            "class_group_id": class_group_id,
            "section": section,
            "min_score": min_score,
            "max_score": max_score,
        },
        "participation": {
            "eligible_students": eligible_count,
            "total_attempts": len(attempts),
            "completed_attempts": len(completed_attempts),
            "in_progress_attempts": sum(
                1 for a in attempts if a.status == ExamAttempt.Status.IN_PROGRESS
            ),
            "flagged_attempts": sum(1 for a in attempts if a.is_flagged),
        },
        "score_summary": {
            "total_marks": exam_max,
            "total_score_sum": round(sum(scores), 2),
            "avg_score": round(sum(scores) / len(scores), 2) if scores else 0.0,
            "max_score": max(scores) if scores else 0.0,
            "min_score": min(scores) if scores else 0.0,
            "pass_count": pass_count,
            "pass_rate": round((pass_count / len(scores)) * 100.0, 2) if scores else 0.0,
        },
        "per_question": per_question,
        "test_cases_summary": {
            "total_submissions": total_submissions,
            "accepted_submissions": accepted_submissions,
            "total_test_cases": total_test_cases,
            "passed_test_cases": passed_test_cases,
            "pass_rate": round((passed_test_cases / total_test_cases) * 100.0, 2)
            if total_test_cases > 0
            else 0.0,
        },
        "mcq_accuracy": {
            "total_responses": total_mcq_responses,
            "correct_responses": correct_mcq_responses,
            "accuracy_percentage": round((correct_mcq_responses / total_mcq_responses) * 100.0, 2)
            if total_mcq_responses > 0
            else 0.0,
        },
        "completion_time": {
            "avg_minutes": round(sum(durations) / len(durations), 2) if durations else 0.0,
            "min_minutes": min(durations) if durations else 0.0,
            "max_minutes": max(durations) if durations else 0.0,
        },
        "violations": {
            "total_violations": sum(violation_counts.values()),
            "flagged_attempts": sum(1 for a in attempts if a.is_flagged),
            "by_type": violation_counts,
        },
        "rankings": rankings,
        "class_comparison": class_comparison,
    }


def generate_exam_report_pdf(analytics: dict[str, Any]) -> bytes:
    """Render exam analytics report as PDF bytes using reportlab."""
    exam = analytics["exam"]
    part = analytics["participation"]
    scores = analytics["score_summary"]
    tc = analytics["test_cases_summary"]
    mcq = analytics["mcq_accuracy"]

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        title=f"Exam Analytics - {exam['title']}",
    )
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"<b>{DEMO_HEADER}</b>", styles["Title"]),
        Paragraph(f"Exam Analytics Report: {exam['title']}", styles["Heading2"]),
        Spacer(1, 8),
    ]

    summary_rows = [
        ["Exam Type", exam["exam_type"], "Status", exam["status"], "Total Marks", str(exam["total_marks"])],
        ["Completed Attempts", str(part["completed_attempts"]), "Avg Score", str(scores["avg_score"]), "Max / Min", f"{scores['max_score']} / {scores['min_score']}"],
        ["Pass Rate", f"{scores['pass_rate']}%", "MCQ Accuracy", f"{mcq['accuracy_percentage']}%", "TC Pass Rate", f"{tc['pass_rate']}%"],
    ]
    elements.append(_styled_table(summary_rows, col_widths=[110, 120, 100, 110, 100, 120]))
    elements.append(Spacer(1, 12))

    if analytics["per_question"]:
        elements.append(Paragraph("Per-Question Analysis", styles["Heading3"]))
        q_rows = [["Question", "Type", "Max Marks", "Answered", "Unanswered", "Avg Score"]]
        for q in analytics["per_question"]:
            q_rows.append(
                [
                    q["title"][:40],
                    q["question_type"],
                    str(q["max_marks"]),
                    str(q["answered_count"]),
                    str(q["unanswered_count"]),
                    str(q["avg_score"]),
                ]
            )
        elements.append(_styled_table(q_rows, col_widths=[240, 80, 75, 75, 80, 75]))
        elements.append(Spacer(1, 12))

    if analytics["rankings"]:
        elements.append(Paragraph("Student Rankings", styles["Heading3"]))
        r_rows = [["Rank", "Reg No", "Student Name", "Class", "Total", "Coding", "MCQ", "Time (m)", "Violations"]]
        for r in analytics["rankings"]:
            r_rows.append(
                [
                    str(r["rank"]),
                    r["reg_no"],
                    r["student_name"][:24],
                    r["class_group_name"][:18] or "-",
                    str(r["total_score"]),
                    str(r["coding_score"]),
                    str(r["mcq_score"]),
                    str(r["completion_minutes"] if r["completion_minutes"] is not None else "-"),
                    str(r["violations_count"]),
                ]
            )
        elements.append(_styled_table(r_rows, col_widths=[40, 85, 140, 100, 55, 55, 50, 60, 65]))

    doc.build(elements)
    return buffer.getvalue()


def generate_exam_report_xlsx(analytics: dict[str, Any]) -> bytes:
    """Render exam analytics report as XLSX bytes using openpyxl."""
    wb = Workbook()
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    def style_header(ws):
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font

    # Sheet 1: Summary
    ws_sum = wb.active
    ws_sum.title = "Summary"
    ws_sum.append(["Metric", "Value"])
    style_header(ws_sum)
    exam = analytics["exam"]
    part = analytics["participation"]
    scores = analytics["score_summary"]
    tc = analytics["test_cases_summary"]
    mcq = analytics["mcq_accuracy"]
    comp = analytics["completion_time"]
    viol = analytics["violations"]

    summary_items = [
        ("Header", DEMO_HEADER),
        ("Exam ID", exam["id"]),
        ("Exam Title", exam["title"]),
        ("Exam Type", exam["exam_type"]),
        ("Status", exam["status"]),
        ("Total Marks", exam["total_marks"]),
        ("Eligible Students", part["eligible_students"]),
        ("Total Attempts", part["total_attempts"]),
        ("Completed Attempts", part["completed_attempts"]),
        ("Flagged Attempts", part["flagged_attempts"]),
        ("Average Score", scores["avg_score"]),
        ("Max Score", scores["max_score"]),
        ("Min Score", scores["min_score"]),
        ("Pass Rate (%)", scores["pass_rate"]),
        ("Test Cases Passed", f"{tc['passed_test_cases']} / {tc['total_test_cases']} ({tc['pass_rate']}%)"),
        ("MCQ Accuracy (%)", mcq["accuracy_percentage"]),
        ("Avg Completion (min)", comp["avg_minutes"]),
        ("Total Violations", viol["total_violations"]),
    ]
    for k, v in summary_items:
        ws_sum.append([k, v])

    # Sheet 2: Rankings
    ws_rank = wb.create_sheet("Rankings")
    ws_rank.append(
        [
            "Rank",
            "Reg No",
            "Student Name",
            "Class Group",
            "Section",
            "Status",
            "Total Score",
            "Coding Score",
            "MCQ Score",
            "Lab Manual",
            "Viva",
            "Practical",
            "Completion (min)",
            "Violations",
            "Flagged",
        ]
    )
    style_header(ws_rank)
    for r in analytics["rankings"]:
        ws_rank.append(
            [
                r["rank"],
                r["reg_no"],
                r["student_name"],
                r["class_group_name"],
                r["section"],
                r["status"],
                r["total_score"],
                r["coding_score"],
                r["mcq_score"],
                r["lab_manual_marks"],
                r["viva_marks"],
                r["practical_marks"],
                r["completion_minutes"],
                r["violations_count"],
                r["is_flagged"],
            ]
        )

    # Sheet 3: Per Question
    ws_q = wb.create_sheet("Per Question")
    ws_q.append(["Question ID", "Title", "Type", "Max Marks", "Answered", "Unanswered", "Avg Score", "Max Achieved"])
    style_header(ws_q)
    for q in analytics["per_question"]:
        ws_q.append(
            [
                q["question_id"],
                q["title"],
                q["question_type"],
                q["max_marks"],
                q["answered_count"],
                q["unanswered_count"],
                q["avg_score"],
                q["max_score"],
            ]
        )

    # Sheet 4: Class Comparison
    ws_cls = wb.create_sheet("Class Comparison")
    ws_cls.append(["Class Group ID", "Class Group", "Section", "Students", "Avg Score", "Max Score", "Min Score"])
    style_header(ws_cls)
    for c in analytics["class_comparison"]:
        ws_cls.append(
            [
                c["class_group_id"],
                c["class_group_name"],
                c["section"],
                c["students_count"],
                c["avg_score"],
                c["max_score"],
                c["min_score"],
            ]
        )

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Role Dashboard Aggregators
# ---------------------------------------------------------------------------


def build_student_dashboard(user: User) -> dict[str, Any]:
    summary = build_student_summary(user)
    profile = getattr(user, "student_profile", None)
    dept = profile.department if profile else None
    now = timezone.now()
    today = timezone.localdate()

    upcoming_exams_qs = Exam.objects.filter(
        status__in=[Exam.Status.PUBLISHED, Exam.Status.SCHEDULED],
        end_at__gte=now,
    )
    if dept:
        upcoming_exams_qs = upcoming_exams_qs.filter(Q(department=dept) | Q(department__isnull=True))

    upcoming_exams = [
        {
            "id": e.id,
            "title": e.title,
            "exam_type": e.exam_type,
            "start_at": e.start_at.isoformat(),
            "end_at": e.end_at.isoformat(),
            "duration_minutes": e.duration_minutes,
        }
        for e in upcoming_exams_qs.order_by("start_at")[:5]
    ]

    unread_notifications = Notification.objects.filter(recipient=user, is_read=False).count()
    upcoming_events = list(
        CalendarEvent.objects.filter(end_date__gte=today)
        .filter(Q(scope=CalendarEvent.Scope.COLLEGE) | Q(department=dept))
        .order_by("start_date")
        .values("id", "title", "event_type", "start_date", "end_date")[:5]
    )

    return {
        "role": User.Role.STUDENT,
        "demo_label": DEMO_HEADER,
        "student": summary["student"],
        "attendance": summary["attendance"],
        "overall": summary["overall"],
        "recent_results": summary["results"][:5],
        "upcoming_exams": upcoming_exams,
        "unread_notifications": unread_notifications,
        "upcoming_events": upcoming_events,
    }


def build_teacher_dashboard(user: User) -> dict[str, Any]:
    dept = get_user_department(user)
    assigned_class_ids = get_teacher_assigned_class_ids(user)

    exams_qs = Exam.objects.filter(created_by=user)
    if dept:
        exams_qs = Exam.objects.filter(Q(created_by=user) | Q(department=dept)).distinct()

    recent_exams = [
        {
            "id": e.id,
            "title": e.title,
            "exam_type": e.exam_type,
            "status": e.status,
            "total_marks": float(e.total_marks),
            "result_published": e.result_published,
            "attempts_count": e.attempts.count(),
        }
        for e in exams_qs.order_by("-created_at")[:5]
    ]

    pending_eval_attempts = ExamAttempt.objects.filter(
        exam__in=exams_qs,
        status__in=[ExamAttempt.Status.SUBMITTED, ExamAttempt.Status.AUTO_SUBMITTED],
    ).count()

    return {
        "role": User.Role.TEACHER,
        "demo_label": DEMO_HEADER,
        "department": {"id": dept.id, "code": dept.code, "name": dept.name} if dept else None,
        "assigned_classes_count": len(assigned_class_ids),
        "total_exams": exams_qs.count(),
        "published_exams": exams_qs.filter(status=Exam.Status.PUBLISHED).count(),
        "released_exams": exams_qs.filter(Q(result_published=True) | Q(status=Exam.Status.RELEASED)).count(),
        "pending_evaluation_attempts": pending_eval_attempts,
        "recent_exams": recent_exams,
        "unread_notifications": Notification.objects.filter(recipient=user, is_read=False).count(),
    }


def build_hod_dashboard(user: User) -> dict[str, Any]:
    dept = get_user_department(user)
    if dept is None:
        return {
            "role": User.Role.HOD,
            "demo_label": DEMO_HEADER,
            "department": None,
            "students_count": 0,
            "teachers_count": 0,
            "class_groups_count": 0,
            "exams_count": 0,
            "released_exams_count": 0,
            "feedback_count": 0,
            "feedback_avg_rating": 0.0,
            "recent_exams": [],
        }

    dept_exams = Exam.objects.filter(department=dept)
    fb_agg = FeedbackEntry.objects.filter(department=dept).aggregate(
        cnt=Count("id"), avg=Avg("rating")
    )
    recent_exams = [
        {
            "id": e.id,
            "title": e.title,
            "exam_type": e.exam_type,
            "status": e.status,
            "total_marks": float(e.total_marks),
            "result_published": e.result_published,
            "attempts_count": e.attempts.count(),
        }
        for e in dept_exams.order_by("-created_at")[:5]
    ]

    return {
        "role": User.Role.HOD,
        "demo_label": DEMO_HEADER,
        "department": {"id": dept.id, "code": dept.code, "name": dept.name},
        "students_count": StudentProfile.objects.filter(department=dept).count(),
        "teachers_count": TeacherProfile.objects.filter(department=dept).count(),
        "class_groups_count": ClassGroup.objects.filter(department=dept).count(),
        "exams_count": dept_exams.count(),
        "released_exams_count": dept_exams.filter(
            Q(result_published=True) | Q(status=Exam.Status.RELEASED)
        ).count(),
        "feedback_count": fb_agg["cnt"] or 0,
        "feedback_avg_rating": round(float(fb_agg["avg"]), 2) if fb_agg["avg"] else 0.0,
        "recent_exams": recent_exams,
    }


def build_principal_dashboard(user: User) -> dict[str, Any]:
    departments = list(Department.objects.all().order_by("code"))
    dept_breakdown = []
    for d in departments:
        d_exams = Exam.objects.filter(department=d)
        d_released = d_exams.filter(
            Q(result_published=True) | Q(status=Exam.Status.RELEASED)
        ).count()
        d_total_exams = d_exams.count()
        dept_breakdown.append(
            {
                "id": d.id,
                "code": d.code,
                "name": d.name,
                "students_count": StudentProfile.objects.filter(department=d).count(),
                "teachers_count": TeacherProfile.objects.filter(department=d).count(),
                "exams_count": d_total_exams,
                "released_exams_count": d_released,
                "unpublished_exams_count": d_total_exams - d_released,
            }
        )

    fb_agg = FeedbackEntry.objects.aggregate(cnt=Count("id"), avg=Avg("rating"))
    return {
        "role": User.Role.PRINCIPAL,
        "demo_label": DEMO_HEADER,
        "college_name": SystemConfig.get_solo().college_name,
        "totals": {
            "departments": len(departments),
            "students": StudentProfile.objects.count(),
            "teachers": TeacherProfile.objects.count(),
            "exams": Exam.objects.count(),
            "released_exams": Exam.objects.filter(
                Q(result_published=True) | Q(status=Exam.Status.RELEASED)
            ).count(),
            "announcements": Announcement.objects.filter(
                status=Announcement.Status.PUBLISHED
            ).count(),
        },
        "feedback": {
            "total_entries": fb_agg["cnt"] or 0,
            "avg_rating": round(float(fb_agg["avg"]), 2) if fb_agg["avg"] else 0.0,
        },
        "department_breakdown": dept_breakdown,
    }


def build_admin_dashboard(user: User) -> dict[str, Any]:
    config = SystemConfig.get_solo()
    role_counts = dict(
        User.objects.values("role").annotate(cnt=Count("id")).values_list("role", "cnt")
    )
    recent_audits = [
        {
            "id": a.id,
            "action": a.action,
            "actor_role": a.actor_role,
            "target_type": a.target_type,
            "target_id": a.target_id,
            "created_at": a.created_at.isoformat(),
        }
        for a in AuditLog.objects.order_by("-created_at")[:10]
    ]
    recent_reports = [
        {
            "id": r.id,
            "report_type": r.report_type,
            "format": r.format,
            "status": r.status,
            "created_at": r.created_at.isoformat(),
        }
        for r in ReportJob.objects.order_by("-created_at")[:10]
    ]

    return {
        "role": User.Role.ADMIN,
        "demo_label": DEMO_HEADER,
        "system_config": {
            "college_name": config.college_name,
            "demo_mode": config.demo_mode,
            "attendance_provider": config.attendance_provider,
            "enable_ocr": config.enable_ocr,
            "judge0_mode": getattr(settings, "JUDGE0_MODE", "demo"),
        },
        "users_by_role": role_counts,
        "totals": {
            "users": User.objects.count(),
            "departments": Department.objects.count(),
            "exams": Exam.objects.count(),
            "questions": Question.objects.count(),
            "report_jobs": ReportJob.objects.count(),
        },
        "recent_audit_logs": recent_audits,
        "recent_report_jobs": recent_reports,
    }
