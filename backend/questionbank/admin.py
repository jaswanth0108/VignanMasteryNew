from django.contrib import admin

from questionbank.models import (
    CodingQuestionDetail,
    MCQQuestionDetail,
    Question,
    TestCase,
)


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "question_type", "difficulty", "status", "marks", "version")
    list_filter = ("question_type", "difficulty", "status")
    search_fields = ("title", "topic")


admin.site.register(CodingQuestionDetail)
admin.site.register(MCQQuestionDetail)
admin.site.register(TestCase)
