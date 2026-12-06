from django.urls import include, path
from rest_framework.routers import DefaultRouter

from notifications.views import (
    AnnouncementViewSet,
    NotificationViewSet,
    UnreadNotificationCountView,
)

router = DefaultRouter()
router.register("announcements", AnnouncementViewSet, basename="announcement")
router.register("", NotificationViewSet, basename="notification")

urlpatterns = [
    path(
        "unread-count/",
        UnreadNotificationCountView.as_view(),
        name="notification-unread-count",
    ),
    path("", include(router.urls)),
]
