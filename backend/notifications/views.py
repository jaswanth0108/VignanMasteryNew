from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import (
    get_teacher_assigned_class_ids,
    get_user_department,
    is_authenticated_user,
)
from notifications.models import Announcement, Notification
from notifications.serializers import AnnouncementSerializer, NotificationSerializer
from notifications.services import publish_announcement


def _published_active_q(now):
    return (
        Q(status=Announcement.Status.PUBLISHED)
        & (Q(scheduled_at__isnull=True) | Q(scheduled_at__lte=now))
        & (Q(expires_at__isnull=True) | Q(expires_at__gt=now))
    )


class AnnouncementViewSet(viewsets.ModelViewSet):
    """CRUD, publish, and archive endpoints for announcements scoped by role."""

    serializer_class = AnnouncementSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if not is_authenticated_user(user):
            return Announcement.objects.none()

        qs = Announcement.objects.select_related(
            "target_department",
            "target_class_group",
            "created_by",
        )
        now = timezone.now()

        if user.role in (User.Role.ADMIN, User.Role.PRINCIPAL):
            scoped = qs
        elif user.role == User.Role.HOD:
            hod_dept = get_user_department(user)
            dept_filter = (
                Q(target_scope=Announcement.TargetScope.DEPARTMENT, target_department=hod_dept)
                | Q(
                    target_scope=Announcement.TargetScope.CLASS_GROUP,
                    target_class_group__department=hod_dept,
                )
                if hod_dept is not None
                else Q(pk__isnull=True)
            )
            visible_published = _published_active_q(now) & (
                Q(target_scope__in=[Announcement.TargetScope.ALL, Announcement.TargetScope.TEACHERS])
                | dept_filter
            )
            scoped = qs.filter(visible_published | Q(created_by=user) | dept_filter).distinct()
        elif user.role == User.Role.TEACHER:
            dept = get_user_department(user)
            class_ids = get_teacher_assigned_class_ids(user)
            target_q = Q(
                target_scope__in=[Announcement.TargetScope.ALL, Announcement.TargetScope.TEACHERS]
            )
            if dept is not None:
                target_q |= Q(
                    target_scope=Announcement.TargetScope.DEPARTMENT,
                    target_department=dept,
                )
            if class_ids:
                target_q |= Q(
                    target_scope=Announcement.TargetScope.CLASS_GROUP,
                    target_class_group_id__in=class_ids,
                )
            scoped = qs.filter((_published_active_q(now) & target_q) | Q(created_by=user)).distinct()
        else:
            # STUDENT
            profile = getattr(user, "student_profile", None)
            target_q = Q(
                target_scope__in=[Announcement.TargetScope.ALL, Announcement.TargetScope.STUDENTS]
            )
            if profile is not None:
                if profile.department_id:
                    target_q |= Q(
                        target_scope=Announcement.TargetScope.DEPARTMENT,
                        target_department_id=profile.department_id,
                    )
                if profile.class_group_id:
                    target_q |= Q(
                        target_scope=Announcement.TargetScope.CLASS_GROUP,
                        target_class_group_id=profile.class_group_id,
                    )
            scoped = qs.filter(_published_active_q(now) & target_q).distinct()

        category = self.request.query_params.get("category")
        if category:
            scoped = scoped.filter(category=category)
        target_scope = self.request.query_params.get("target_scope")
        if target_scope:
            scoped = scoped.filter(target_scope=target_scope)
        ann_status = self.request.query_params.get("status")
        if ann_status:
            scoped = scoped.filter(status=ann_status)
        department = self.request.query_params.get("department")
        if department:
            scoped = scoped.filter(target_department_id=department)
        search = self.request.query_params.get("search")
        if search:
            scoped = scoped.filter(Q(title__icontains=search) | Q(body__icontains=search))
        return scoped

    def _ensure_can_write(self, user, instance: Announcement | None = None):
        if not is_authenticated_user(user) or user.role == User.Role.STUDENT:
            raise PermissionDenied("Students cannot create or modify announcements.")
        if instance is None:
            return
        if user.role in (User.Role.ADMIN, User.Role.PRINCIPAL):
            return
        if user.role == User.Role.HOD:
            hod_dept = get_user_department(user)
            if instance.created_by_id == user.id:
                return
            if hod_dept is not None and (
                instance.target_department_id == hod_dept.id
                or (
                    instance.target_class_group_id is not None
                    and instance.target_class_group.department_id == hod_dept.id
                )
            ):
                return
            raise PermissionDenied("You can only modify announcements in your department.")
        if user.role == User.Role.TEACHER:
            if instance.created_by_id != user.id:
                raise PermissionDenied("Teachers can only modify announcements they created.")

    def perform_create(self, serializer):
        self._ensure_can_write(self.request.user)
        announcement = serializer.save(created_by=self.request.user)
        if announcement.status == Announcement.Status.PUBLISHED:
            publish_announcement(announcement)

    def perform_update(self, serializer):
        instance = self.get_object()
        self._ensure_can_write(self.request.user, instance)
        prev_status = instance.status
        announcement = serializer.save()
        if (
            prev_status != Announcement.Status.PUBLISHED
            and announcement.status == Announcement.Status.PUBLISHED
        ):
            publish_announcement(announcement)

    def perform_destroy(self, instance):
        self._ensure_can_write(self.request.user, instance)
        instance.delete()

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        announcement = self.get_object()
        self._ensure_can_write(request.user, announcement)
        notified_count = publish_announcement(announcement)
        data = self.get_serializer(announcement).data
        data["notified_count"] = notified_count
        return Response(data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        announcement = self.get_object()
        self._ensure_can_write(request.user, announcement)
        announcement.status = Announcement.Status.ARCHIVED
        announcement.save(update_fields=["status", "updated_at"])
        return Response(self.get_serializer(announcement).data, status=status.HTTP_200_OK)


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    """List and mark-read endpoints for the authenticated user's notifications."""

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = Notification.objects.filter(recipient=self.request.user)
        is_read = self.request.query_params.get("is_read")
        if is_read is not None:
            lowered = is_read.strip().lower()
            if lowered in ("true", "1"):
                qs = qs.filter(is_read=True)
            elif lowered in ("false", "0"):
                qs = qs.filter(is_read=False)
        return qs

    @action(detail=True, methods=["post"], url_path="mark-read")
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        if not notification.is_read:
            notification.is_read = True
            notification.save(update_fields=["is_read"])
        return Response(self.get_serializer(notification).data, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], url_path="mark-all-read")
    def mark_all_read(self, request):
        updated = Notification.objects.filter(recipient=request.user, is_read=False).update(
            is_read=True
        )
        return Response({"updated": updated}, status=status.HTTP_200_OK)


class UnreadNotificationCountView(APIView):
    """Return unread notification count for the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({"unread_count": count}, status=status.HTTP_200_OK)
