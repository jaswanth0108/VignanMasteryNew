"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  LogIn,
} from "lucide-react";
import { LogoPlaceholder } from "@/components/LogoPlaceholder";
import {
  ApiError,
  getPortalPathForRole,
  login,
  type UserRole,
} from "@/lib/api";
import { DESIGN_TOKENS } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

interface RoleMeta {
  role: UserRole;
  queryKey: string;
  label: string;
  identifierLabel: string;
  placeholder: string;
  demoLoginId: string;
}

const ROLE_OPTIONS: RoleMeta[] = [
  {
    role: "STUDENT",
    queryKey: "student",
    label: "Student",
    identifierLabel: "Registration Number",
    placeholder: "e.g. 23L31A0501",
    demoLoginId: "23L31A0501",
  },
  {
    role: "TEACHER",
    queryKey: "teacher",
    label: "Teacher",
    identifierLabel: "Employee ID",
    placeholder: "e.g. TCH-CSE-01",
    demoLoginId: "TCH-CSE-01",
  },
  {
    role: "HOD",
    queryKey: "hod",
    label: "HOD",
    identifierLabel: "Employee ID",
    placeholder: "e.g. HOD-CSE",
    demoLoginId: "HOD-CSE",
  },
  {
    role: "PRINCIPAL",
    queryKey: "principal",
    label: "Principal",
    identifierLabel: "Employee ID",
    placeholder: "e.g. PRIN001",
    demoLoginId: "PRIN001",
  },
  {
    role: "ADMIN",
    queryKey: "admin",
    label: "Admin",
    identifierLabel: "College Code",
    placeholder: "e.g. ADMIN001",
    demoLoginId: "ADMIN001",
  },
];

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role")?.toLowerCase();

  const [selectedRole, setSelectedRole] = useState<UserRole>("STUDENT");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [duplicateSessionPrompt, setDuplicateSessionPrompt] = useState(false);

  useEffect(() => {
    if (!roleParam) return;
    const match = ROLE_OPTIONS.find(
      (opt) => opt.queryKey === roleParam || opt.role.toLowerCase() === roleParam
    );
    if (match) {
      setSelectedRole(match.role);
    }
  }, [roleParam]);

  const activeRoleMeta =
    ROLE_OPTIONS.find((opt) => opt.role === selectedRole) ?? ROLE_OPTIONS[0];

  async function submitLogin(forceLogin = false) {
    setErrorMessage(null);
    setRateLimited(false);
    setDuplicateSessionPrompt(false);

    if (!loginId.trim() || !password) {
      setErrorMessage(`Please enter your ${activeRoleMeta.identifierLabel} and password.`);
      return;
    }

    setLoading(true);
    try {
      const response = await login({
        role: selectedRole,
        login_id: loginId.trim(),
        password,
        force_login: forceLogin,
      });

      if (response.user.must_change_password) {
        router.push("/change-password");
        return;
      }

      router.push(getPortalPathForRole(response.user.role));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setRateLimited(true);
          setErrorMessage(
            err.message || "Too many login attempts. Please wait a moment and try again."
          );
        } else if (err.status === 409 || err.code === "duplicate_session") {
          setDuplicateSessionPrompt(true);
          setErrorMessage(
            err.message ||
              "An active session already exists for this account. You can sign in here to replace it."
          );
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage("Unable to reach the authentication server. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitLogin(false);
  }

  function fillDemoCredentials(meta: RoleMeta) {
    setSelectedRole(meta.role);
    setLoginId(meta.demoLoginId);
    setPassword("Demo@1234");
    setErrorMessage(null);
    setRateLimited(false);
    setDuplicateSessionPrompt(false);
  }

  return (
    <main className="min-h-[calc(100vh-37px)] bg-[#F8FAFC] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Portal Selection</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Login Card */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8 lg:col-span-3">
            <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-5">
              <LogoPlaceholder className="h-12 w-20" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
                  {DESIGN_TOKENS.institution.shortName} Institutional Access
                </p>
                <h1 className="text-xl font-bold text-[#0F2942]">
                  {activeRoleMeta.label} Sign In
                </h1>
              </div>
            </div>

            {/* Role Selector */}
            <div className="mt-5">
              <p className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Select Role
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {ROLE_OPTIONS.map((opt) => {
                  const isSelected = opt.role === selectedRole;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(opt.role);
                        setErrorMessage(null);
                        setDuplicateSessionPrompt(false);
                      }}
                      className={cn(
                        "rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors",
                        isSelected
                          ? "border-[#0F2942] bg-[#0F2942] text-white"
                          : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#1E3A8A]"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Alerts */}
            {errorMessage && (
              <div
                role="alert"
                className={cn(
                  "mt-5 rounded-md border p-3.5 text-sm",
                  rateLimited
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : duplicateSessionPrompt
                      ? "border-sky-300 bg-sky-50 text-sky-900"
                      : "border-red-300 bg-red-50 text-red-900"
                )}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="flex-1">
                    <p className="font-medium">{errorMessage}</p>
                    {duplicateSessionPrompt && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void submitLogin(true)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                      >
                        Replace Existing Session &amp; Sign In
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="login-id"
                  className="block text-sm font-medium text-[#0F172A]"
                >
                  {activeRoleMeta.identifierLabel}
                </label>
                <input
                  id="login-id"
                  name="login_id"
                  type="text"
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder={activeRoleMeta.placeholder}
                  className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 font-mono text-sm text-[#0F172A] placeholder:text-[#64748B]/70 focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#1E3A8A] hover:underline"
                  >
                    Forgot / Recovery?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="block w-full rounded-md border border-[#E2E8F0] bg-[#FFFFFF] py-2 pl-3 pr-10 text-sm text-[#0F172A] placeholder:text-[#64748B]/70 focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[#64748B] hover:text-[#0F172A]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{loading ? "Signing in..." : `Sign In as ${activeRoleMeta.label}`}</span>
              </button>
            </form>
          </div>

          {/* Demo Helper Box */}
          <aside className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm lg:col-span-2">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1E3A8A]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#0F2942]">Quick Demo Login</h2>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-900">
                DEMO
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#64748B]">
              Click any seeded demo account below to autofill credentials (password:{" "}
              <code className="rounded bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[#0F172A]">
                Demo@1234
              </code>
              ).
            </p>

            <div className="mt-4 space-y-2">
              {ROLE_OPTIONS.map((meta) => (
                <button
                  key={meta.role}
                  type="button"
                  onClick={() => fillDemoCredentials(meta)}
                  className="flex w-full items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left transition-colors hover:border-[#1E3A8A] hover:bg-white"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A]">{meta.label}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {meta.demoLoginId}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#1E3A8A]">Fill</span>
                </button>
              ))}
            </div>

            <div className="mt-5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
                <p>
                  Demo Admin account (<span className="font-mono">ADMIN001</span>) is shared for
                  evaluation. Institutional production deployments use per-admin credentials.
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-1.5 text-xs text-[#64748B]">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Rate-limited &amp; audit-logged authentication</span>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-37px)] items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
          Loading sign-in portal...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
