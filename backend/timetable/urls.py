from django.urls import include, path
from rest_framework.routers import DefaultRouter

from timetable.views import (
    PeriodSlotViewSet,
    RoomLabViewSet,
    ScheduleView,
    TimetableEntryViewSet,
    TimetableVersionViewSet,
)

router = DefaultRouter()
router.register("period-slots", PeriodSlotViewSet, basename="period-slot")
router.register("rooms", RoomLabViewSet, basename="room-lab")
router.register("versions", TimetableVersionViewSet, basename="timetable-version")
router.register("entries", TimetableEntryViewSet, basename="timetable-entry")

urlpatterns = [
    path("schedule/", ScheduleView.as_view(), name="timetable-schedule"),
    path("", include(router.urls)),
]
