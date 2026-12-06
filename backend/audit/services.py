from typing import Any

from audit.models import AuditLog


def get_client_ip(request: Any) -> str | None:
    """Extract client IP address from Django/DRF request."""
    if request is None:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip() or None
    return request.META.get("REMOTE_ADDR") or None


def log_audit(
    actor: Any = None,
    action: str = "",
    target_type: str = "",
    target_id: str | int = "",
    details: dict | None = None,
    request: Any = None,
) -> AuditLog:
    """Record an audit log entry. Safe for both authenticated and anonymous actors."""
    resolved_actor = None
    actor_role = ""
    if actor is not None and getattr(actor, "is_authenticated", False):
        resolved_actor = actor
        actor_role = getattr(actor, "role", "") or ""

    user_agent = ""
    if request is not None:
        user_agent = (request.META.get("HTTP_USER_AGENT") or "")[:512]

    return AuditLog.objects.create(
        actor=resolved_actor,
        actor_role=actor_role,
        action=action,
        target_type=target_type,
        target_id="" if target_id is None else str(target_id),
        details=details or {},
        ip_address=get_client_ip(request),
        user_agent=user_agent,
    )
