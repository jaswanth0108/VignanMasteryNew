from celery import shared_task

from exams.services import auto_submit_expired_attempts


@shared_task(name="exams.auto_submit_expired_attempts")
def task_auto_submit_expired_attempts() -> int:
    """Periodic task to auto-submit exam attempts whose server deadline has expired."""
    return auto_submit_expired_attempts()
