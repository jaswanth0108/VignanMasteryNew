import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login as django_login, logout as django_logout
from django.core.mail import send_mail
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from accounts.models import LoginAttempt, PasswordResetRequest, User, UserSession
from accounts.permissions import IsHODOrAdmin, get_user_department
from accounts.serializers import (
    AdminResetPasswordSerializer,
    ChangePasswordSerializer,
    ForgotPasswordSerializer,
    LoginSerializer,
    PasswordResetRequestListSerializer,
    RecoveryRequestSerializer,
    ResetPasswordSerializer,
    UserSummarySerializer,
)
from audit.services import get_client_ip, log_audit

SESSION_TTL_HOURS = 24
LOCKOUT_WINDOW_MINUTES = 5
MAX_FAILED_ATTEMPTS = 5


class LoginRateThrottle(AnonRateThrottle):
    scope = "login"


def _can_manage_target_user(actor: User, target: User) -> bool:
    """Admin can manage any user; HOD can manage Students/Teachers in their own department."""
    if actor.role == User.Role.ADMIN:
        return True
    if actor.role == User.Role.HOD:
        if target.role not in {User.Role.STUDENT, User.Role.TEACHER}:
            return False
        actor_dept = get_user_department(actor)
        target_dept = get_user_department(target)
        return actor_dept is not None and target_dept is not None and actor_dept.id == target_dept.id
    return False


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        role = serializer.validated_data["role"]
        login_id = serializer.validated_data["login_id"].strip()
        password = serializer.validated_data["password"]
        invalidate_other = serializer.validated_data["invalidate_other_sessions"]

        ip = get_client_ip(request)
        ua = (request.META.get("HTTP_USER_AGENT") or "")[:512]

        # Check recent failed attempts for rate limiting / brute-force protection
        window_start = timezone.now() - timedelta(minutes=LOCKOUT_WINDOW_MINUTES)
        recent_failures = LoginAttempt.objects.filter(
            login_id=login_id,
            success=False,
            created_at__gte=window_start,
        ).count()
        if recent_failures >= MAX_FAILED_ATTEMPTS:
            LoginAttempt.objects.create(
                login_id=login_id,
                role=role,
                success=False,
                failure_reason="rate_limited",
                ip_address=ip,
                user_agent=ua,
            )
            log_audit(
                action="LOGIN_RATE_LIMITED",
                target_type="User",
                target_id=login_id,
                details={"role": role, "recent_failures": recent_failures},
                request=request,
            )
            return Response(
                {"detail": "Too many failed login attempts. Please try again later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        existing_user = User.objects.filter(login_id=login_id).first()
        if existing_user and not existing_user.is_active:
            LoginAttempt.objects.create(
                login_id=login_id,
                role=role,
                user=existing_user,
                success=False,
                failure_reason="inactive_account",
                ip_address=ip,
                user_agent=ua,
            )
            log_audit(
                actor=existing_user,
                action="LOGIN_FAILED",
                target_type="User",
                target_id=existing_user.id,
                details={"reason": "inactive_account", "role": role},
                request=request,
            )
            return Response(
                {"detail": "This account is inactive. Contact your HOD or Admin for recovery."},
                status=status.HTTP_403_FORBIDDEN,
            )

        user = authenticate(request=request, username=login_id, password=password)
        if user is None:
            LoginAttempt.objects.create(
                login_id=login_id,
                role=role,
                user=existing_user,
                success=False,
                failure_reason="invalid_credentials",
                ip_address=ip,
                user_agent=ua,
            )
            log_audit(
                action="LOGIN_FAILED",
                target_type="User",
                target_id=login_id,
                details={"reason": "invalid_credentials", "role": role},
                request=request,
            )
            return Response(
                {"detail": "Invalid login ID or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if user.role != role:
            LoginAttempt.objects.create(
                login_id=login_id,
                role=role,
                user=user,
                success=False,
                failure_reason="role_mismatch",
                ip_address=ip,
                user_agent=ua,
            )
            log_audit(
                actor=user,
                action="LOGIN_FAILED",
                target_type="User",
                target_id=user.id,
                details={"reason": "role_mismatch", "requested_role": role, "actual_role": user.role},
                request=request,
            )
            return Response(
                {"detail": "Selected role does not match this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        now = timezone.now()
        active_sessions_qs = UserSession.objects.filter(
            user=user, is_active=True, expires_at__gt=now
        )
        duplicate_session_detected = active_sessions_qs.exists()
        if invalidate_other and duplicate_session_detected:
            active_sessions_qs.update(is_active=False)

        token = secrets.token_urlsafe(48)
        session = UserSession.objects.create(
            user=user,
            token=token,
            is_active=True,
            expires_at=now + timedelta(hours=SESSION_TTL_HOURS),
            ip_address=ip,
            user_agent=ua,
        )

        # Also establish Django session for cookie-based clients
        django_login(request, user)

        LoginAttempt.objects.create(
            login_id=login_id,
            role=role,
            user=user,
            success=True,
            ip_address=ip,
            user_agent=ua,
        )
        log_audit(
            actor=user,
            action="LOGIN_SUCCESS",
            target_type="UserSession",
            target_id=session.id,
            details={"duplicate_session_detected": duplicate_session_detected},
            request=request,
        )

        active_count = UserSession.objects.filter(
            user=user, is_active=True, expires_at__gt=now
        ).count()

        return Response(
            {
                "token": session.token,
                "expires_at": session.expires_at,
                "duplicate_session_detected": duplicate_session_detected,
                "active_sessions_count": active_count,
                "user": UserSummarySerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if isinstance(request.auth, UserSession):
            request.auth.is_active = False
            request.auth.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="LOGOUT",
            target_type="User",
            target_id=request.user.id,
            request=request,
        )
        django_logout(request)
        return Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSummarySerializer(request.user).data, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"user": request.user})
        serializer.is_valid(raise_exception=True)

        if not request.user.check_password(serializer.validated_data["old_password"]):
            return Response(
                {"detail": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        request.user.set_password(serializer.validated_data["new_password"])
        request.user.must_change_password = False
        request.user.save(update_fields=["password", "must_change_password"])

        log_audit(
            actor=request.user,
            action="PASSWORD_CHANGED",
            target_type="User",
            target_id=request.user.id,
            request=request,
        )
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)


class ForgotPasswordView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        login_id = serializer.validated_data["login_id"].strip()
        role = serializer.validated_data.get("role")
        qs = User.objects.filter(login_id=login_id, is_active=True)
        if role:
            qs = qs.filter(role=role)
        user = qs.first()

        if user is not None:
            token = secrets.token_urlsafe(32)
            PasswordResetRequest.objects.create(
                user=user,
                token=token,
                expires_at=timezone.now() + timedelta(hours=1),
                is_recovery_request=False,
            )
            if user.email:
                send_mail(
                    subject="Vignan Mastery 2.0 - Password Reset",
                    message=(
                        f"Hello {user.full_name},\n\n"
                        f"Use this token to reset your password: {token}\n"
                        f"It expires in 1 hour."
                    ),
                    from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@viit.edu.in"),
                    recipient_list=[user.email],
                    fail_silently=True,
                )
            log_audit(
                actor=user,
                action="PASSWORD_RESET_REQUESTED",
                target_type="User",
                target_id=user.id,
                request=request,
            )

        return Response(
            {"detail": "If an active matching account exists, a password reset link/token has been issued."},
            status=status.HTTP_200_OK,
        )


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        token = serializer.validated_data["token"].strip()
        reset_req = PasswordResetRequest.objects.select_related("user").filter(token=token).first()
        if reset_req is None or reset_req.used or reset_req.is_expired:
            return Response(
                {"detail": "Invalid or expired reset token."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = reset_req.user
        user.set_password(serializer.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])

        reset_req.used = True
        reset_req.save(update_fields=["used"])

        # Revoke existing active sessions on password reset
        UserSession.objects.filter(user=user, is_active=True).update(is_active=False)

        log_audit(
            actor=user,
            action="PASSWORD_RESET_COMPLETED",
            target_type="User",
            target_id=user.id,
            request=request,
        )
        return Response({"detail": "Password has been reset successfully."}, status=status.HTTP_200_OK)


class RecoveryRequestView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RecoveryRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        login_id = serializer.validated_data["login_id"].strip()
        role = serializer.validated_data.get("role")
        reason = serializer.validated_data.get("reason", "")

        qs = User.objects.filter(login_id=login_id)
        if role:
            qs = qs.filter(role=role)
        user = qs.first()

        if user is not None:
            token = secrets.token_urlsafe(32)
            PasswordResetRequest.objects.create(
                user=user,
                token=token,
                expires_at=timezone.now() + timedelta(days=2),
                is_recovery_request=True,
                reason=reason,
            )
            log_audit(
                actor=user,
                action="ACCOUNT_RECOVERY_REQUESTED",
                target_type="User",
                target_id=user.id,
                details={"reason": reason},
                request=request,
            )

        return Response(
            {"detail": "Account recovery request submitted for HOD/Admin review."},
            status=status.HTTP_201_CREATED,
        )


class RecoveryRequestListView(generics.ListAPIView):
    permission_classes = [IsHODOrAdmin]
    serializer_class = PasswordResetRequestListSerializer

    def get_queryset(self):
        qs = PasswordResetRequest.objects.select_related("user").filter(
            is_recovery_request=True, used=False
        )
        if self.request.user.role == User.Role.HOD:
            dept = get_user_department(self.request.user)
            if dept is None:
                return qs.none()
            qs = qs.filter(user__role__in=[User.Role.STUDENT, User.Role.TEACHER]).filter(
                user__student_profile__department=dept
            ) | qs.filter(user__role__in=[User.Role.STUDENT, User.Role.TEACHER]).filter(
                user__teacher_profile__department=dept
            )
        return qs.distinct()


class ApproveRecoveryRequestView(APIView):
    permission_classes = [IsHODOrAdmin]

    def post(self, request, pk: int):
        recovery = get_object_or_404(PasswordResetRequest, pk=pk, is_recovery_request=True)
        target = recovery.user
        if not _can_manage_target_user(request.user, target):
            return Response({"detail": "Not permitted to approve recovery for this user."}, status=status.HTTP_403_FORBIDDEN)

        target.is_active = True
        target.must_change_password = True
        temp_password = secrets.token_urlsafe(10)
        target.set_password(temp_password)
        target.save(update_fields=["is_active", "must_change_password", "password"])

        recovery.approved_by = request.user
        recovery.approved_at = timezone.now()
        recovery.used = True
        recovery.save(update_fields=["approved_by", "approved_at", "used"])

        log_audit(
            actor=request.user,
            action="ACCOUNT_RECOVERY_APPROVED",
            target_type="User",
            target_id=target.id,
            details={"recovery_request_id": recovery.id},
            request=request,
        )
        return Response(
            {
                "detail": "Account recovered and reactivated.",
                "login_id": target.login_id,
                "temporary_password": temp_password,
            },
            status=status.HTTP_200_OK,
        )


class UserActivateView(APIView):
    permission_classes = [IsHODOrAdmin]

    def post(self, request, pk: int):
        target = get_object_or_404(User, pk=pk)
        if not _can_manage_target_user(request.user, target):
            return Response({"detail": "Not permitted to manage this user."}, status=status.HTTP_403_FORBIDDEN)
        target.is_active = True
        target.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="USER_ACTIVATED",
            target_type="User",
            target_id=target.id,
            request=request,
        )
        return Response({"detail": "User activated.", "user": UserSummarySerializer(target).data})


class UserDeactivateView(APIView):
    permission_classes = [IsHODOrAdmin]

    def post(self, request, pk: int):
        target = get_object_or_404(User, pk=pk)
        if target.id == request.user.id:
            return Response({"detail": "You cannot deactivate your own account."}, status=status.HTTP_400_BAD_REQUEST)
        if not _can_manage_target_user(request.user, target):
            return Response({"detail": "Not permitted to manage this user."}, status=status.HTTP_403_FORBIDDEN)
        target.is_active = False
        target.save(update_fields=["is_active"])
        UserSession.objects.filter(user=target, is_active=True).update(is_active=False)
        log_audit(
            actor=request.user,
            action="USER_DEACTIVATED",
            target_type="User",
            target_id=target.id,
            request=request,
        )
        return Response({"detail": "User deactivated.", "user": UserSummarySerializer(target).data})


class AdminResetPasswordView(APIView):
    permission_classes = [IsHODOrAdmin]

    def post(self, request, pk: int):
        target = get_object_or_404(User, pk=pk)
        if not _can_manage_target_user(request.user, target):
            return Response({"detail": "Not permitted to reset password for this user."}, status=status.HTTP_403_FORBIDDEN)

        serializer = AdminResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        temp_password = (serializer.validated_data.get("new_password") or "").strip() or secrets.token_urlsafe(10)

        target.set_password(temp_password)
        target.must_change_password = True
        target.save(update_fields=["password", "must_change_password"])
        UserSession.objects.filter(user=target, is_active=True).update(is_active=False)

        log_audit(
            actor=request.user,
            action="ADMIN_PASSWORD_RESET",
            target_type="User",
            target_id=target.id,
            request=request,
        )
        return Response(
            {
                "detail": "Password reset successfully.",
                "login_id": target.login_id,
                "temporary_password": temp_password,
            },
            status=status.HTTP_200_OK,
        )
