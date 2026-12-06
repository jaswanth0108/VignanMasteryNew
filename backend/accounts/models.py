from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    """Custom manager using login_id as the unique authentication identifier."""

    def create_user(self, login_id: str, password: str | None = None, **extra_fields):
        if not login_id:
            raise ValueError("The login_id field must be set.")
        login_id = login_id.strip()
        user = self.model(login_id=login_id, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, login_id: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("role", User.Role.ADMIN)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self.create_user(login_id=login_id, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Unified institutional user model for Student, Teacher, HOD, Principal, and Admin."""

    class Role(models.TextChoices):
        STUDENT = "STUDENT", "Student"
        TEACHER = "TEACHER", "Teacher"
        HOD = "HOD", "Head of Department"
        PRINCIPAL = "PRINCIPAL", "Principal"
        ADMIN = "ADMIN", "Admin"

    login_id = models.CharField(
        max_length=64,
        unique=True,
        help_text="Registration No, Employee ID, or College Admin Code.",
    )
    full_name = models.CharField(max_length=255)
    email = models.EmailField(blank=True, default="")
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.STUDENT)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    must_change_password = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = "login_id"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["login_id"]

    def __str__(self) -> str:
        return f"{self.login_id} ({self.role})"


class LoginAttempt(models.Model):
    """Records every authentication attempt for security monitoring and rate limiting."""

    login_id = models.CharField(max_length=64, db_index=True)
    role = models.CharField(max_length=20, blank=True, default="")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="login_attempts",
    )
    success = models.BooleanField(default=False)
    failure_reason = models.CharField(max_length=100, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=512, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        status = "OK" if self.success else f"FAIL({self.failure_reason})"
        return f"{self.login_id} [{self.role}] - {status}"


class UserSession(models.Model):
    """Server-side tracked session token with expiry and duplicate session detection."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sessions",
    )
    token = models.CharField(max_length=128, unique=True, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=512, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_expired(self) -> bool:
        return timezone.now() >= self.expires_at

    def __str__(self) -> str:
        return f"Session({self.user.login_id}, active={self.is_active})"


class PasswordResetRequest(models.Model):
    """Supports self-service password reset tokens and Admin/HOD-approved recovery."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_requests",
    )
    token = models.CharField(max_length=128, unique=True, db_index=True)
    expires_at = models.DateTimeField()
    used = models.BooleanField(default=False)
    is_recovery_request = models.BooleanField(default=False)
    reason = models.TextField(blank=True, default="")
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="approved_recovery_requests",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_expired(self) -> bool:
        return timezone.now() >= self.expires_at

    def __str__(self) -> str:
        kind = "Recovery" if self.is_recovery_request else "Reset"
        return f"{kind}({self.user.login_id}, used={self.used})"
