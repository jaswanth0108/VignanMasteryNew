from django.urls import include, path
from rest_framework.routers import DefaultRouter

from calendar.views import CalendarEventViewSet

router = DefaultRouter()
router.register("events", CalendarEventViewSet, basename="calendar-event")

urlpatterns = [
    path("", include(router.urls)),
]
