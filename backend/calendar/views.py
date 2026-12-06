from django.db.models import Q
from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated

from accounts.permissions import (
    IsHODPrincipalOrAdmin,
    can_manage_department,
    get_user_department,
    is_admin,
    is_hod,
    is_principal,
)
from audit.services import log_audit
from calendar.models import CalendarEvent
from calendar.serializers import CalendarEventSerializer


class CalendarEventViewSet(viewsets.ModelViewSet):
    """
    Academic Calendar events.
    - Student/Teacher: read college-wide + own department events.
    - HOD: read college-wide + own department; manage own department events.
    - Principal/Admin: manage all events.
    """

    queryset = CalendarEvent.objects.select_related("department", "created_by").all()
    serializer_class = CalendarEventSerializer

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsHODPrincipalOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()

        if is_admin(user) or is_principal(user):
            pass
        elif is_hod(user):
            qs = qs.filter(
                Q(scope=CalendarEvent.Scope.COLLEGE) | Q(department__hod=user)
            )
        else:
            dept = get_user_department(user)
            if dept is not None:
                qs = qs.filter(
                    Q(scope=CalendarEvent.Scope.COLLEGE) | Q(department=dept)
                )
            else:
                qs = qs.filter(scope=CalendarEvent.Scope.COLLEGE)

        params = self.request.query_params
        if params.get("event_type"):
            qs = qs.filter(event_type=params["event_type"])
        if params.get("scope"):
            qs = qs.filter(scope=params["scope"])
        if params.get("department"):
            qs = qs.filter(department_id=params["department"])
        if params.get("start_date"):
            qs = qs.filter(end_date__gte=params["start_date"])
        if params.get("end_date"):
            qs = qs.filter(start_date__lte=params["end_date"])
        if params.get("month"):
            # Expected format: YYYY-MM
            try:
                year_str, month_str = params["month"].split("-")
                qs = qs.filter(start_date__year=int(year_str), start_date__month=int(month_str))
            except (ValueError, TypeError):
                pass
        if params.get("search"):
            term = params["search"].strip()
            qs = qs.filter(Q(title__icontains=term) | Q(description__icontains=term))

        return qs

    def _assert_can_manage(self, scope: str, department) -> None:
        user = self.request.user
        if is_admin(user) or is_principal(user):
            return
        if is_hod(user):
            if scope != CalendarEvent.Scope.DEPARTMENT:
                raise PermissionDenied("HOD can only manage department-scoped calendar events.")
            if not can_manage_department(user, department):
                raise PermissionDenied("HOD can only manage calendar events for their own department.")
            return
        raise PermissionDenied("You do not have permission to manage calendar events.")

    def perform_create(self, serializer):
        scope = serializer.validated_data.get("scope", CalendarEvent.Scope.COLLEGE)
        dept = serializer.validated_data.get("department")
        self._assert_can_manage(scope, dept)
        event = serializer.save(created_by=self.request.user)
        log_audit(
            actor=self.request.user,
            action="calendar.event_created",
            target_type="CalendarEvent",
            target_id=event.id,
            details={"title": event.title, "scope": event.scope, "event_type": event.event_type},
            request=self.request,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        self._assert_can_manage(instance.scope, instance.department)
        new_scope = serializer.validated_data.get("scope", instance.scope)
        new_dept = serializer.validated_data.get("department", instance.department)
        self._assert_can_manage(new_scope, new_dept)
        event = serializer.save()
        log_audit(
            actor=self.request.user,
            action="calendar.event_updated",
            target_type="CalendarEvent",
            target_id=event.id,
            details={"title": event.title, "scope": event.scope},
            request=self.request,
        )

    def perform_destroy(self, instance):
        self._assert_can_manage(instance.scope, instance.department)
        event_id = instance.id
        title = instance.title
        instance.delete()
        log_audit(
            actor=self.request.user,
            action="calendar.event_deleted",
            target_type="CalendarEvent",
            target_id=event_id,
            details={"title": title},
            request=self.request,
        )
