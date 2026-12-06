from django.contrib import admin

from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamBlueprintSection,
    ExamQuestion,
    ExamViolationEvent,
)


@admin.register(Exam)
class ExamAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "exam_type", "status", "start_at", "end_at", "total_marks")
    list_filter = ("exam_type", "status")
    search_fields = ("title",)


admin.site.register(ExamBlueprintSection)
admin.site.register(ExamQuestion)
admin.site.register(ExamAttempt)
admin.site.register(ExamAnswer)
admin.site.register(ExamViolationEvent)
