from django.urls import path

from reports.views import (
    AdminDashboardView,
    ExamAnalyticsView,
    ExamExportView,
    HODDashboardView,
    PrincipalDashboardView,
    StudentDashboardView,
    StudentReportCardPDFView,
    StudentSummaryView,
    TeacherDashboardView,
)

urlpatterns = [
    path("student/summary/", StudentSummaryView.as_view(), name="student-summary"),
    path("student/report-card.pdf", StudentReportCardPDFView.as_view(), name="student-report-card-pdf"),
    path("exams/<int:exam_id>/analytics/", ExamAnalyticsView.as_view(), name="exam-analytics"),
    path("exams/<int:exam_id>/export/", ExamExportView.as_view(), name="exam-export"),
    path("dashboard/student/", StudentDashboardView.as_view(), name="dashboard-student"),
    path("dashboard/teacher/", TeacherDashboardView.as_view(), name="dashboard-teacher"),
    path("dashboard/hod/", HODDashboardView.as_view(), name="dashboard-hod"),
    path("dashboard/principal/", PrincipalDashboardView.as_view(), name="dashboard-principal"),
    path("dashboard/admin/", AdminDashboardView.as_view(), name="dashboard-admin"),
]
