from typing import Iterable

from django.db.models import QuerySet
from rest_framework.permissions import BasePermission

from accounts.models import User


def is_authenticated_user(user) -> bool:
    return bool(user and getattr(user, "is_authenticated", False) and getattr(user, "is_active", False))


def has_any_role(user, roles: Iterable[str]) -> bool:
    return is_authenticated_user(user) and getattr(user, "role", None) in set(roles)


def is_student(user) -> bool:
    return has_any_role(user, [User.Role.STUDENT])


def is_teacher(user) -> bool:
    return has_any_role(user, [User.Role.TEACHER])


def is_hod(user) -> bool:
    return has_any_role(user, [User.Role.HOD])


def is_principal(user) -> bool:
    return has_any_role(user, [User.Role.PRINCIPAL])


def is_admin(user) -> bool:
    return has_any_role(user, [User.Role.ADMIN])


def get_user_department(user):
    """Return the primary Department associated with the user, if any."""
    if user is None or not getattr(user, "is_authenticated", False):
        return None
    if user.role == User.Role.HOD:
        return user.headed_departments.first()
    if user.role == User.Role.TEACHER and hasattr(user, "teacher_profile"):
        return user.teacher_profile.department
    if user.role == User.Role.STUDENT and hasattr(user, "student_profile"):
        return user.student_profile.department
    return None


def get_teacher_assigned_class_ids(user) -> list[int]:
    """Return ClassGroup IDs assigned to a teacher (fail-closed if no assignments)."""
    if not is_teacher(user):
        return []
    class_ids: set[int] = set()
    try:
        from academics import models as academics_models

        assignment_model = getattr(academics_models, "TeacherSubjectAssignment", None)
        if assignment_model is not None:
            class_ids.update(
                assignment_model.objects.filter(teacher__user=user).values_list(
                    "class_group_id", flat=True
                )
            )
        class_group_model = getattr(academics_models, "ClassGroup", None)
        if class_group_model is not None and hasattr(class_group_model, "class_teacher"):
            class_ids.update(
                class_group_model.objects.filter(class_teacher__user=user).values_list(
                    "id", flat=True
                )
            )
    except Exception:
        return []
    return list(class_ids)


class RolePermission(BasePermission):
    """Central DRF permission checking ``allowed_roles`` on the permission or view."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view) -> bool:
        roles = getattr(view, "allowed_roles", None) or self.allowed_roles
        if not roles:
            return is_authenticated_user(request.user)
        return has_any_role(request.user, roles)


class IsAdmin(RolePermission):
    allowed_roles = (User.Role.ADMIN,)


class IsPrincipalOrAdmin(RolePermission):
    allowed_roles = (User.Role.PRINCIPAL, User.Role.ADMIN)


class IsHODOrAdmin(RolePermission):
    allowed_roles = (User.Role.HOD, User.Role.ADMIN)


class IsHODPrincipalOrAdmin(RolePermission):
    allowed_roles = (User.Role.HOD, User.Role.PRINCIPAL, User.Role.ADMIN)


class IsTeacherOrAbove(RolePermission):
    allowed_roles = (
        User.Role.TEACHER,
        User.Role.HOD,
        User.Role.PRINCIPAL,
        User.Role.ADMIN,
    )


class IsStaffImportPermitted(RolePermission):
    """Admin, HOD, and Teacher (further scoped to dept/assigned classes)."""

    allowed_roles = (User.Role.ADMIN, User.Role.HOD, User.Role.TEACHER)


class IsStudent(RolePermission):
    allowed_roles = (User.Role.STUDENT,)


def scope_departments_queryset(user, qs: QuerySet) -> QuerySet:
    if not is_authenticated_user(user):
        return qs.none()
    if user.role in {User.Role.ADMIN, User.Role.PRINCIPAL}:
        return qs
    if user.role == User.Role.HOD:
        return qs.filter(hod=user)
    dept = get_user_department(user)
    if dept is not None:
        return qs.filter(pk=dept.pk)
    return qs.none()


def scope_students_queryset(user, qs: QuerySet) -> QuerySet:
    if not is_authenticated_user(user):
        return qs.none()
    if user.role in {User.Role.ADMIN, User.Role.PRINCIPAL}:
        return qs
    if user.role == User.Role.HOD:
        return qs.filter(department__hod=user)
    if user.role == User.Role.TEACHER:
        class_ids = get_teacher_assigned_class_ids(user)
        if not class_ids:
            return qs.none()
        return qs.filter(class_group_id__in=class_ids)
    if user.role == User.Role.STUDENT:
        return qs.filter(user=user)
    return qs.none()


def scope_teachers_queryset(user, qs: QuerySet) -> QuerySet:
    if not is_authenticated_user(user):
        return qs.none()
    if user.role in {User.Role.ADMIN, User.Role.PRINCIPAL}:
        return qs
    if user.role == User.Role.HOD:
        return qs.filter(department__hod=user)
    if user.role == User.Role.TEACHER:
        return qs.filter(user=user)
    return qs.none()


def scope_class_groups_queryset(user, qs: QuerySet) -> QuerySet:
    if not is_authenticated_user(user):
        return qs.none()
    if user.role in {User.Role.ADMIN, User.Role.PRINCIPAL}:
        return qs
    if user.role == User.Role.HOD:
        return qs.filter(department__hod=user)
    if user.role == User.Role.TEACHER:
        class_ids = get_teacher_assigned_class_ids(user)
        if not class_ids:
            return qs.none()
        return qs.filter(id__in=class_ids)
    if user.role == User.Role.STUDENT and hasattr(user, "student_profile"):
        cg_id = user.student_profile.class_group_id
        return qs.filter(id=cg_id) if cg_id else qs.none()
    return qs.none()


def can_manage_department(user, department) -> bool:
    if not is_authenticated_user(user) or department is None:
        return False
    if user.role == User.Role.ADMIN:
        return True
    if user.role == User.Role.HOD:
        return department.hod_id == user.id
    return False


def can_import_into_class_group(user, class_group) -> bool:
    if not is_authenticated_user(user) or class_group is None:
        return False
    if user.role == User.Role.ADMIN:
        return True
    if user.role == User.Role.HOD:
        return class_group.department.hod_id == user.id
    if user.role == User.Role.TEACHER:
        return class_group.id in get_teacher_assigned_class_ids(user)
    return False
