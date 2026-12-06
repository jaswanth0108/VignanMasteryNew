from django.urls import path

from accounts.views import (
    AdminResetPasswordView,
    ApproveRecoveryRequestView,
    ChangePasswordView,
    ForgotPasswordView,
    LoginView,
    LogoutView,
    MeView,
    RecoveryRequestListView,
    RecoveryRequestView,
    ResetPasswordView,
    UserActivateView,
    UserDeactivateView,
)

urlpatterns = [
    path("login/", LoginView.as_view(), name="accounts-login"),
    path("logout/", LogoutView.as_view(), name="accounts-logout"),
    path("me/", MeView.as_view(), name="accounts-me"),
    path("change-password/", ChangePasswordView.as_view(), name="accounts-change-password"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="accounts-forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="accounts-reset-password"),
    path("recovery-request/", RecoveryRequestView.as_view(), name="accounts-recovery-request"),
    path("recovery-requests/", RecoveryRequestListView.as_view(), name="accounts-recovery-requests"),
    path(
        "recovery-requests/<int:pk>/approve/",
        ApproveRecoveryRequestView.as_view(),
        name="accounts-recovery-approve",
    ),
    path("users/<int:pk>/activate/", UserActivateView.as_view(), name="accounts-user-activate"),
    path("users/<int:pk>/deactivate/", UserDeactivateView.as_view(), name="accounts-user-deactivate"),
    path(
        "users/<int:pk>/admin-reset-password/",
        AdminResetPasswordView.as_view(),
        name="accounts-user-admin-reset-password",
    ),
]
