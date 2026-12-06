from celery import shared_task

from .models import CodeSubmission
from .services import evaluate_submission_against_testcases


@shared_task
def evaluate_coding_submission_task(
    submission_id: int,
    test_cases_payload: list[dict],
    max_marks: float = 10.0,
    time_limit_ms: int = 2000,
    memory_limit_kb: int = 262144,
) -> dict:
    """Celery task to evaluate a CodeSubmission against test cases asynchronously."""
    submission = CodeSubmission.objects.get(id=submission_id)
    evaluate_submission_against_testcases(
        submission=submission,
        test_cases=test_cases_payload,
        max_marks=max_marks,
        time_limit_ms=time_limit_ms,
        memory_limit_kb=memory_limit_kb,
    )
    return {
        "submission_id": submission.id,
        "status": submission.status,
        "passed_tests": submission.passed_tests,
        "total_tests": submission.total_tests,
        "score": submission.score,
    }
