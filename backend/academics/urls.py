from django.urls import include, path
from rest_framework.routers import DefaultRouter

from academics.views import (
    AcademicYearViewSet,
    BatchViewSet,
    ClassGroupViewSet,
    CourseViewSet,
    LeadershipViewSet,
    SemesterViewSet,
    StudentAcademicContextView,
    StudentClassAssignmentViewSet,
    StudentViewSet,
    SubjectViewSet,
    TeacherSubjectAssignmentViewSet,
    TeacherViewSet,
)

router = DefaultRouter()
router.register("academic-years", AcademicYearViewSet, basename="academic-year")
router.register("semesters", SemesterViewSet, basename="semester")
router.register("courses", CourseViewSet, basename="course")
router.register("subjects", SubjectViewSet, basename="subject")
router.register("batches", BatchViewSet, basename="batch")
router.register("class-groups", ClassGroupViewSet, basename="class-group")
router.register(
    "teacher-assignments", TeacherSubjectAssignmentViewSet, basename="teacher-assignment"
)
router.register(
    "student-assignments", StudentClassAssignmentViewSet, basename="student-assignment"
)
router.register("students", StudentViewSet, basename="student")
router.register("teachers", TeacherViewSet, basename="teacher")
router.register("leadership", LeadershipViewSet, basename="leadership")

urlpatterns = [
    path("my-context/", StudentAcademicContextView.as_view(), name="my-context"),
    path("", include(router.urls)),
]
