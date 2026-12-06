from django.utils import timezone
from rest_framework import exceptions
from rest_framework.authentication import BaseAuthentication

from accounts.models import UserSession


class UserSessionAuthentication(BaseAuthentication):
    """Authenticate requests using ``Authorization: Bearer <token>`` against UserSession."""

    keyword = "Bearer"

    def authenticate_header(self, request) -> str:
        return self.keyword

    def authenticate(self, request):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() not in {"bearer", "token"}:
            return None

        token = parts[1].strip()
        if not token:
            return None

        session = (
            UserSession.objects.select_related("user")
            .filter(token=token, is_active=True)
            .first()
        )
        if session is None:
            raise exceptions.AuthenticationFailed("Invalid or revoked session token.")

        if session.is_expired or session.expires_at <= timezone.now():
            session.is_active = False
            session.save(update_fields=["is_active"])
            raise exceptions.AuthenticationFailed("Session has expired. Please log in again.")

        if not session.user.is_active:
            raise exceptions.AuthenticationFailed("User account is inactive.")

        return (session.user, session)
