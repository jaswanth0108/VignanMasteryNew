from django.urls import include, path
from rest_framework.routers import DefaultRouter

from questionbank.views import (
    QuestionImportApproveView,
    QuestionImportDetailView,
    QuestionImportUploadView,
    QuestionViewSet,
    TestCaseViewSet,
)

router = DefaultRouter()
router.register("questions", QuestionViewSet, basename="question")
router.register("test-cases", TestCaseViewSet, basename="test-case")

urlpatterns = [
    path("import/upload/", QuestionImportUploadView.as_view(), name="question-import-upload"),
    path("import/<int:batch_id>/", QuestionImportDetailView.as_view(), name="question-import-detail"),
    path("import/<int:batch_id>/approve/", QuestionImportApproveView.as_view(), name="question-import-approve"),
    path("", include(router.urls)),
]
