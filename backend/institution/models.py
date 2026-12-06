from django.conf import settings
from django.db import models


class Department(models.Model):
    """Academic department within Vignan Institute of Information Technology."""

    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    hod = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="headed_departments",
    )

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class SystemConfig(models.Model):
    """Singleton institutional configuration for runtime policies and demo flags."""

    demo_mode = models.BooleanField(default=True)
    leaderboard_tie_break = models.CharField(
        max_length=64,
        default="earliest_submission",
        help_text="Policy used to break ties on exam leaderboards.",
    )
    leaderboard_display_policy = models.CharField(
        max_length=64,
        default="top_10_plus_self",
        help_text="Controls leaderboard visibility for students.",
    )
    enable_ocr = models.BooleanField(default=False)
    attendance_provider = models.CharField(max_length=64, default="demo")
    college_name = models.CharField(
        max_length=255,
        default="Vignan Institute of Information Technology (Autonomous)",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "System Configuration"
        verbose_name_plural = "System Configuration"

    @classmethod
    def get_solo(cls) -> "SystemConfig":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self) -> str:
        return f"{self.college_name} (demo_mode={self.demo_mode})"
