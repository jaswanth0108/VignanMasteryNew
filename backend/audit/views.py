from rest_framework import generics

from accounts.permissions import IsAdmin
from audit.models import AuditLog
from audit.serializers import AuditLogSerializer


class AuditLogListView(generics.ListAPIView):
    """Admin-only paginated and filterable audit log feed."""

    permission_classes = [IsAdmin]
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        qs = AuditLog.objects.select_related("actor").all()
        params = self.request.query_params

        action = params.get("action")
        if action:
            qs = qs.filter(action__icontains=action.strip())

        actor = params.get("actor")
        if actor:
            actor = actor.strip()
            if actor.isdigit():
                qs = qs.filter(actor_id=int(actor))
            else:
                qs = qs.filter(actor__login_id__icontains=actor)

        actor_role = params.get("actor_role")
        if actor_role:
            qs = qs.filter(actor_role=actor_role.strip().upper())

        target_type = params.get("target_type")
        if target_type:
            qs = qs.filter(target_type__icontains=target_type.strip())

        date_from = params.get("date_from")
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from.strip())

        date_to = params.get("date_to")
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to.strip())

        return qs
