"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, LifeBuoy, Mail } from "lucide-react";
import { LogoPlaceholder } from "@/components/LogoPlaceholder";
import {
  ApiError,
  confirmPasswordReset,
  requestAccountRecovery,
  requestPasswordReset,
  type UserRole,
} from "@/lib/api";
import { cn } from "@/lib/utils";

type ActiveTab = "reset" | "recovery";

export default function ForgotPasswordPage() {
  const [tab, setTab] = useState<ActiveTab>("reset");

  // Password reset state
  const [resetLoginId, setResetLoginId] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStep, setResetStep] = useState<"request" | "confirm">("request");

  // Account recovery state
  const [recoveryLoginId, setRecoveryLoginId] = useState("");
  const [recoveryRole, setRecoveryRole] = useState<UserRole>("STUDENT");
  const [recoveryReason, setRecoveryReason] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await requestPasswordReset({
        login_id: resetLoginId.trim(),
        email: resetEmail.trim() || undefined,
      });
      if (res.reset_token) {
        setResetToken(res.reset_token);
      }
      setSuccessMsg(
        res.detail ||
          res.message ||
          "Password reset instructions have been issued. Enter your reset token below."
      );
      setResetStep("confirm");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to request password reset.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await confirmPasswordReset({
        token: resetToken.trim(),
        new_password: newPassword,
      });
      setSuccessMsg(
        res.detail || res.message || "Your password has been reset. You may now sign in."
      );
      setNewPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRecoverySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await requestAccountRecovery({
        login_id: recoveryLoginId.trim(),
        role: recoveryRole,
        reason: recoveryReason.trim(),
      });
      setSuccessMsg(
        res.detail ||
          res.message ||
          "Account recovery request submitted for HOD / Admin review."
      );
      setRecoveryReason("");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to submit account recovery request."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-[calc(100vh-37px)] bg-[#F8FAFC] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-lg">
        <div className="mb-6">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Sign In</span>
          </Link>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-5">
            <LogoPlaceholder className="h-12 w-20" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
                Account Assistance
              </p>
              <h1 className="text-xl font-bold text-[#0F2942]">
                Password Reset &amp; Recovery
              </h1>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-[#F8FAFC] p-1 ring-1 ring-[#E2E8F0]">
            <button
              type="button"
              onClick={() => {
                setTab("reset");
                setError(null);
                setSuccessMsg(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded py-2 text-xs font-semibold transition-colors",
                tab === "reset"
                  ? "bg-[#0F2942] text-white"
                  : "text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Forgot Password</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("recovery");
                setError(null);
                setSuccessMsg(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded py-2 text-xs font-semibold transition-colors",
                tab === "recovery"
                  ? "bg-[#0F2942] text-white"
                  : "text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Account Recovery</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === "reset" ? (
            resetStep === "request" ? (
              <form onSubmit={handleRequestReset} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="reset-login-id"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Registration No / Employee ID / College Code
                  </label>
                  <input
                    id="reset-login-id"
                    type="text"
                    value={resetLoginId}
                    onChange={(e) => setResetLoginId(e.target.value)}
                    placeholder="e.g. 23L31A0501"
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 font-mono text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Registered College Email (optional)
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="e.g. 23l31a0501@viit.edu.in"
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>{loading ? "Submitting..." : "Request Reset Token"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetStep("confirm")}
                    className="rounded-md border border-[#E2E8F0] px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Have Token
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="reset-token"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Reset Token
                  </label>
                  <input
                    id="reset-token"
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token from email"
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 font-mono text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    New Password
                  </label>
                  <input
                    id="reset-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                    required
                    minLength={8}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 rounded-md bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                  >
                    {loading ? "Resetting..." : "Confirm New Password"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetStep("request")}
                    className="rounded-md border border-[#E2E8F0] px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Back
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleRecoverySubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="recovery-role"
                  className="block text-sm font-medium text-[#0F172A]"
                >
                  Account Role
                </label>
                <select
                  id="recovery-role"
                  value={recoveryRole}
                  onChange={(e) => setRecoveryRole(e.target.value as UserRole)}
                  className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                >
                  <option value="STUDENT">Student</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="HOD">HOD</option>
                  <option value="PRINCIPAL">Principal</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="recovery-login-id"
                  className="block text-sm font-medium text-[#0F172A]"
                >
                  Institutional ID
                </label>
                <input
                  id="recovery-login-id"
                  type="text"
                  value={recoveryLoginId}
                  onChange={(e) => setRecoveryLoginId(e.target.value)}
                  placeholder="e.g. 23L31A0501"
                  className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 font-mono text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="recovery-reason"
                  className="block text-sm font-medium text-[#0F172A]"
                >
                  Reason for Recovery / Reactivation
                </label>
                <textarea
                  id="recovery-reason"
                  rows={3}
                  value={recoveryReason}
                  onChange={(e) => setRecoveryReason(e.target.value)}
                  placeholder="Explain why your account needs HOD/Admin recovery or reactivation..."
                  className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
              >
                {loading ? "Submitting Request..." : "Submit Recovery Request"}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
