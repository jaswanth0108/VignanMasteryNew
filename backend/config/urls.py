from django.contrib import admin
from django.http import JsonResponse
from django.urls import path


def health(_request):
    return JsonResponse({"status": "ok", "demo": True})


urlpatterns = [path("admin/", admin.site.urls), path("api/health/", health)]
