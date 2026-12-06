from django.contrib import admin

from attendance.models import AttendanceAccessLog, AttendanceRecord


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = ("reg_no", "provider", "is_demo", "overall_pct", "attended", "held", "synced_at")
    list_filter = ("provider", "is_demo")
    search_fields = ("reg_no", "student__user__full_name")


@admin.register(AttendanceAccessLog)
class AttendanceAccessLogAdmin(admin.ModelAdmin):
    list_display = ("student", "accessed_by", "provider", "status", "timestamp")
    list_filter = ("provider", "status")
    search_fields = ("student__reg_no", "accessed_by__login_id")