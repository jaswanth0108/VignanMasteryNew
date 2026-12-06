from django.urls import include, path
from rest_framework.routers import DefaultRouter

from institution.views import (
    BackupTriggerView,
    DepartmentViewSet,
    DetailedHealthView,
    SystemConfigView,
)

router = DefaultRouter()
router.register("departments", DepartmentViewSet, basename="department")

urlpatterns = [
    path("", include(router.urls)),
    path("config/", SystemConfigView.as_view(), name="system-config"),
    path("health/detailed/", DetailedHealthView.as_view(), name="institution-health-detailed"),
    path("backup/trigger/", BackupTriggerView.as_view(), name="institution-backup-trigger"),
]
