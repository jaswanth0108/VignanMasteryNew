import importlib.util

from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    return JsonResponse(
        {
            "status": "ok",
            "demo_mode": settings.DEMO_MODE,
            "service": "vignan-mastery-backend",
        }
    )


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="api-health"),
    path("api/accounts/", include("accounts.urls")),
    path("api/audit/", include("audit.urls")),
]

for prefix, module_name in [
    ("api/institution/", "institution.urls"),
    ("api/academics/", "academics.urls"),
    ("api/imports/", "imports.urls"),
    ("api/questionbank/", "questionbank.urls"),
    ("api/exams/", "exams.urls"),
    ("api/judge/", "judge.urls"),
    ("api/timetable/", "timetable.urls"),
    ("api/calendar/", "calendar.urls"),
    ("api/materials/", "materials.urls"),
    ("api/attendance/", "attendance.urls"),
    ("api/notifications/", "notifications.urls"),
    ("api/feedback/", "feedback.urls"),
    ("api/reports/", "reports.urls"),
]:
    if importlib.util.find_spec(module_name) is not None:
        urlpatterns.append(path(prefix, include(module_name)))
