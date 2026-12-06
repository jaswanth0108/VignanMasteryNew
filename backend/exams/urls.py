from django.urls import include, path
from rest_framework.routers import DefaultRouter

from exams.views import (
    AttemptAutosaveView,
    AttemptCodeActionView,
    AttemptLabMarksView,
    AttemptStateView,
    AttemptSubmitView,
    AttemptViolationView,
    ExamViewSet,
)

router = DefaultRouter()
router.register("", ExamViewSet, basename="exam")

urlpatterns = [
    path(
        "attempts/<int:attempt_id>/state/",
        AttemptStateView.as_view(),
        name="exam-attempt-state",
    ),
    path(
        "attempts/<int:attempt_id>/autosave/",
        AttemptAutosaveView.as_view(),
        name="exam-attempt-autosave",
    ),
    path(
        "attempts/<int:attempt_id>/run-code/",
        AttemptCodeActionView.as_view(include_hidden=False),
        name="exam-attempt-run-code",
    ),
    path(
        "attempts/<int:attempt_id>/submit-code/",
        AttemptCodeActionView.as_view(include_hidden=True),
        name="exam-attempt-submit-code",
    ),
    path(
        "attempts/<int:attempt_id>/violation/",
        AttemptViolationView.as_view(),
        name="exam-attempt-violation",
    ),
    path(
        "attempts/<int:attempt_id>/submit/",
        AttemptSubmitView.as_view(),
        name="exam-attempt-submit",
    ),
    path(
        "attempts/<int:attempt_id>/lab-marks/",
        AttemptLabMarksView.as_view(),
        name="exam-attempt-lab-marks",
    ),
    path("", include(router.urls)),
]
