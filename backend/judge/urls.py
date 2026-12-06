from django.urls import path

from .views import PracticeRunView, PracticeSubmissionListView

app_name = "judge"

urlpatterns = [
    path("practice/run/", PracticeRunView.as_view(), name="practice-run"),
    path(
        "practice/submissions/",
        PracticeSubmissionListView.as_view(),
        name="practice-submissions",
    ),
]
