from django.urls import path

from imports.views import (
    StudentImportConfirmView,
    StudentImportErrorReportView,
    StudentImportPreviewView,
    StudentImportUploadView,
)

urlpatterns = [
    path("students/upload/", StudentImportUploadView.as_view(), name="student-import-upload"),
    path(
        "students/<uuid:batch_id>/preview/",
        StudentImportPreviewView.as_view(),
        name="student-import-preview",
    ),
    path(
        "students/<uuid:batch_id>/confirm/",
        StudentImportConfirmView.as_view(),
        name="student-import-confirm",
    ),
    path(
        "students/<uuid:batch_id>/error-report/",
        StudentImportErrorReportView.as_view(),
        name="student-import-error-report",
    ),
]
