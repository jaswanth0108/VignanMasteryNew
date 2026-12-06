from django.urls import path

from attendance.views import (
    AttendanceOverviewView,
    StudentAttendanceMeView,
    StudentAttendanceRefreshView,
)

urlpatterns = [
    path("me/", StudentAttendanceMeView.as_view(), name="attendance-me"),
    path("refresh/", StudentAttendanceRefreshView.as_view(), name="attendance-refresh"),
    path("overview/", AttendanceOverviewView.as_view(), name="attendance-overview"),
]