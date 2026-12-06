from django.urls import include, path
from rest_framework.routers import DefaultRouter

from feedback.views import FeedbackEntryViewSet

router = DefaultRouter()
router.register("", FeedbackEntryViewSet, basename="feedback")

urlpatterns = [
    path("", include(router.urls)),
]
