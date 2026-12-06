"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Code2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trophy,
  User,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ApiError,
  apiGet,
  fetchMe,
  getStoredUser,
  type AuthUser,
  type UserRole,
} from "@/lib/api";

export interface DashboardQuickLink {
  label: string;
  description: string;
  href: string;
}

export interface UpcomingModuleItem {
  title: string;
  phase: string;
  description: string;
}

interface RoleDashboardViewProps {
  quickLinks?: DashboardQuickLink[];
  upcomingModules?: UpcomingModuleItem[];
}

interface StudentDashboardData {
  role: "STUDENT";
  demo_label?: string;
  student?: {
    full_name?: string;
    reg_no?: string;
    department_code?: string;
    class_group_name?: string | null;
  };
  attendance?: {
    percentage?: number;
    is_demo?: boolean;
    label?: string;
  };
  overall?: {
    exams_completed?: number;
    total_score?: number;
    total_marks?: number;
    overall_percentage?: number;
  };
  recent_results?: Array<{
    exam_id: number;
    exam_title: string;
    exam_type?: string;
    subject_code?: string;
    total_score: number;
    total_marks: number;
    percentage: number;
  }>;
  upcoming_exams?: Array<{
    id: number;
    title: string;
    exam_type?: string;
    start_at?: string;
  }>;
  unread_notifications?: number;
  upcoming_events?: Array<{
    id: number;
    title: string;
    event_date?: string;
    start_date?: string;
    event_type?: string;
  }>;
}

interface TeacherDashboardData {
  role: "TEACHER";
  demo_label?: string;
  department?: { code?: string; name?: string } | string | null;
  assigned_classes_count?: number;
  total_exams?: number;
  published_exams?: number;
  released_exams?: number;
  pending_evaluation_attempts?: number;
  recent_exams?: Array<{
    id: number;
    title: string;
    exam_type?: string;
    status?: string;
    total_marks?: number;
    attempts_count?: number;
    completed_count?: number;
  }>;
  unread_notifications?: number;
}

interface HodDashboardData {
  role: "HOD";
  demo_label?: string;
  department?: { code?: string; name?: string } | string | null;
  students_count?: number;
  teachers_count?: number;
  class_groups_count?: number;
  exams_count?: number;
  released_exams_count?: number;
  feedback_count?: number;
  feedback_avg_rating?: number | null;
  recent_exams?: Array<{
    id: number;
    title: string;
    exam_type?: string;
    status?: string;
    total_marks?: number;
    attempts_count?: number;
  }>;
}

interface PrincipalDashboardData {
  role: "PRINCIPAL";
  demo_label?: string;
  college_name?: string;
  totals?: {
    departments?: number;
    students?: number;
    teachers?: number;
    exams?: number;
    released_exams?: number;
    announcements?: number;
  };
  feedback?: {
    total_entries?: number;
    avg_rating?: number | null;
  };
  department_breakdown?: Array<{
    id: number;
    code: string;
    name: string;
    students_count: number;
    teachers_count: number;
    exams_count: number;
    released_exams_count: number;
    unpublished_exams_count: number;
  }>;
}

interface AdminDashboardData {
  role: "ADMIN";
  demo_label?: string;
  system_config?: {
    college_name?: string;
    demo_mode?: boolean;
    attendance_provider?: string;
    enable_ocr?: boolean;
    judge0_mode?: string;
  };
  users_by_role?: Record<string, number> | Array<{ role: string; count: number }>;
  totals?: {
    users?: number;
    departments?: number;
    exams?: number;
    questions?: number;
    report_jobs?: number;
  };
  recent_audit_logs?: Array<{
    id: number;
    action: string;
    actor_login_id?: string;
    actor?: string;
    target_type?: string;
    created_at?: string;
  }>;
  recent_report_jobs?: Array<{
    id: number;
    report_type: string;
    format: string;
    status: string;
    created_at?: string;
  }>;
}

type DashboardPayload =
  | StudentDashboardData
  | TeacherDashboardData
  | HodDashboardData
  | PrincipalDashboardData
  | AdminDashboardData;

const ROLE_MODULES: Record<UserRole, DashboardQuickLink[]> = {
  STUDENT: [
    { label: "Profile", description: "View institutional identity & contact info.", href: "/portal/student/profile" },
    { label: "Attendance", description: "Demo attendance & 75% eligibility calculator.", href: "/portal/student/attendance" },
    { label: "Exams", description: "Attempt scheduled MCQ & coding exams.", href: "/portal/student/exams" },
    { label: "Coding Contests", description: "Compete in timed coding contests.", href: "/portal/student/contests" },
    { label: "Practice Compiler", description: "Run code across multiple languages.", href: "/portal/student/compiler" },
    { label: "Results & Report Card", description: "Approved scores & PDF report card.", href: "/portal/student/results" },
    { label: "Timetable", description: "Weekly class & lab schedule.", href: "/portal/student/timetable" },
    { label: "Academic Calendar", description: "Holidays, exams & institutional events.", href: "/portal/student/calendar" },
    { label: "Study Materials", description: "Lecture notes, slides & lab manuals.", href: "/portal/student/materials" },
    { label: "Announcements", description: "Department & college notices.", href: "/portal/student/announcements" },
    { label: "Feedback", description: "Submit course & facility feedback.", href: "/portal/student/feedback" },
    { label: "Change Password", description: "Update your account password.", href: "/change-password" },
  ],
  TEACHER: [
    { label: "My Students", description: "Search assigned students & view report summaries.", href: "/portal/teacher/students" },
    { label: "Question Bank", description: "Author MCQ & coding questions.", href: "/portal/teacher/questionbank" },
    { label: "Exams & Contests", description: "Create, evaluate & release assessments.", href: "/portal/teacher/exams" },
    { label: "Reports & Analytics", description: "Exam analytics, rankings & PDF/XLSX export.", href: "/portal/teacher/reports" },
    { label: "Import Students", description: "Bulk import students via Excel Wizard.", href: "/portal/teacher/import" },
    { label: "Timetable", description: "View assigned teaching schedule.", href: "/portal/teacher/timetable" },
    { label: "Study Materials", description: "Upload & manage course materials.", href: "/portal/teacher/materials" },
    { label: "Announcements", description: "Post notices to assigned classes.", href: "/portal/teacher/announcements" },
  ],
  HOD: [
    { label: "Department Students", description: "Manage department student roster.", href: "/portal/hod/students" },
    { label: "Department Teachers", description: "Manage faculty & subject assignments.", href: "/portal/hod/teachers" },
    { label: "Department Reports", description: "Exam analytics & PDF/XLSX exports.", href: "/portal/hod/reports" },
    { label: "Import Students", description: "Bulk import department students.", href: "/portal/hod/import" },
    { label: "Timetable", description: "Manage department section timetables.", href: "/portal/hod/timetable" },
    { label: "Academic Calendar", description: "View & coordinate academic events.", href: "/portal/hod/calendar" },
    { label: "Announcements", description: "Broadcast department announcements.", href: "/portal/hod/announcements" },
    { label: "Feedback", description: "Review department student feedback.", href: "/portal/hod/feedback" },
  ],
  PRINCIPAL: [
    { label: "Departments Overview", description: "Monitor all 11 departments, counts & conflicts.", href: "/portal/principal/departments" },
    { label: "Analytics & Reports", description: "Institution-wide exam analytics & exports.", href: "/portal/principal/reports" },
    { label: "Timetable", description: "Inspect institutional timetables.", href: "/portal/principal/timetable" },
    { label: "Academic Calendar", description: "Manage institutional calendar events.", href: "/portal/principal/calendar" },
    { label: "Announcements", description: "Institution-wide notices & circulars.", href: "/portal/principal/announcements" },
    { label: "Feedback", description: "Review institutional feedback trends.", href: "/portal/principal/feedback" },
  ],
  ADMIN: [
    { label: "Users & Roles", description: "Create, edit & manage all accounts.", href: "/portal/admin/users" },
    { label: "Academics & Depts", description: "Departments, courses, batches & classes.", href: "/portal/admin/academics" },
    { label: "Reports & Analytics", description: "Exam analytics & PDF/XLSX export.", href: "/portal/admin/reports" },
    { label: "Import Students", description: "Bulk import across any department.", href: "/portal/admin/import" },
    { label: "Timetable", description: "Institution timetable configuration.", href: "/portal/admin/timetable" },
    { label: "Academic Calendar", description: "Configure institutional calendar.", href: "/portal/admin/calendar" },
    { label: "Announcements", description: "Manage institutional broadcasts.", href: "/portal/admin/announcements" },
    { label: "Feedback", description: "Moderate & review feedback.", href: "/portal/admin/feedback" },
    { label: "Audit Logs", description: "Inspect security & admin audit trails.", href: "/portal/admin/audit" },
    { label: "System & Health", description: "SystemConfig, OCR, tie-break & backup.", href: "/portal/admin/system" },
  ],
};

const CHART_COLORS = ["#0F2942", "#1E3A8A", "#0284C7", "#0D9488", "#D97706"];

function inferRoleFromPathname(pathname: string): UserRole | null {
  if (pathname.startsWith("/portal/student")) return "STUDENT";
  if (pathname.startsWith("/portal/teacher")) return "TEACHER";
  if (pathname.startsWith("/portal/hod")) return "HOD";
  if (pathname.startsWith("/portal/principal")) return "PRINCIPAL";
  if (pathname.startsWith("/portal/admin")) return "ADMIN";
  return null;
}

function getModuleIcon(href: string) {
  if (href.includes("profile")) return User;
  if (href.includes("attendance")) return Calendar;
  if (href.includes("compiler")) return Code2;
  if (href.includes("contests")) return Trophy;
  if (href.includes("results")) return CheckCircle2;
  if (href.includes("reports")) return BarChart3;
  if (href.includes("import")) return FileSpreadsheet;
  if (href.includes("students") || href.includes("users") || href.includes("teachers")) return Users;
  if (href.includes("departments") || href.includes("academics")) return Building2;
  if (href.includes("announcements")) return Megaphone;
  if (href.includes("feedback")) return MessageSquare;
  if (href.includes("materials") || href.includes("questionbank")) return BookOpen;
  if (href.includes("audit")) return ShieldAlert;
  if (href.includes("system")) return Settings;
  if (href.includes("change-password")) return KeyRound;
  if (href.includes("timetable") || href.includes("calendar")) return Calendar;
  return FileText;
}

function formatDepartmentLabel(
  dept: { code?: string; name?: string } | string | null | undefined
): string {
  if (!dept) return "—";
  if (typeof dept === "string") return dept;
  if (dept.code && dept.name) return `${dept.code} — ${dept.name}`;
  return dept.name || dept.code || "—";
}

function KpiCard({
  label,
  value,
  hint,
  accent = "text-[#0F2942]",
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
        {label}
      </p>
      <p className={`mt-2 text-2xl font-bold ${accent}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-[#64748B]">{hint}</p>}
    </div>
  );
}

export function RoleDashboardView({ quickLinks }: RoleDashboardViewProps) {
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeRole: UserRole =
    user?.role ?? inferRoleFromPathname(pathname) ?? "STUDENT";

  const loadDashboard = useCallback(async (roleToLoad: UserRole) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<DashboardPayload>(
        `/api/reports/dashboard/${roleToLoad.toLowerCase()}/`
      );
      setDashboard(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load live dashboard metrics."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      let resolvedRole: UserRole =
        getStoredUser()?.role ?? inferRoleFromPathname(pathname) ?? "STUDENT";
      try {
        const me = await fetchMe();
        if (!active) return;
        setUser(me);
        resolvedRole = me.role;
      } catch {
        // PortalShell handles auth redirect
      }
      if (active) {
        await loadDashboard(resolvedRole);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [loadDashboard, pathname]);

  const moduleLinks = useMemo(() => {
    const base = ROLE_MODULES[activeRole] ?? [];
    if (!quickLinks || quickLinks.length === 0) return base;
    const seen = new Set(base.map((b) => b.href));
    const extras = quickLinks.filter((q) => !seen.has(q.href));
    return [...base, ...extras];
  }, [activeRole, quickLinks]);

  const adminRoleChartData = useMemo(() => {
    if (!dashboard || dashboard.role !== "ADMIN" || !dashboard.users_by_role) {
      return [];
    }
    if (Array.isArray(dashboard.users_by_role)) {
      return dashboard.users_by_role.map((item) => ({
        name: item.role,
        count: item.count,
      }));
    }
    return Object.entries(dashboard.users_by_role).map(([role, count]) => ({
      name: role,
      count: Number(count) || 0,
    }));
  }, [dashboard]);

  return (
    <div className="space-y-8">
      {/* Signed-in Profile Header */}
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0]">
            <User className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Signed-in Profile
            </p>
            <h2 className="mt-0.5 truncate text-lg font-bold text-[#0F2942]">
              {user?.full_name ?? "Loading profile..."}
            </h2>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#64748B]">
              <span>
                ID:{" "}
                <strong className="font-mono text-[#0F172A]">
                  {user?.login_id ?? "—"}
                </strong>
              </span>
              <span>
                Role:{" "}
                <strong className="font-mono text-[#0F172A]">
                  {activeRole}
                </strong>
              </span>
              {user?.department_code && (
                <span>
                  Department:{" "}
                  <strong className="font-mono text-[#0F172A]">
                    {user.department_code}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadDashboard(activeRole)}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] transition-colors hover:bg-[#E2E8F0] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh Metrics
        </button>
      </section>

      {/* Live Dashboard State */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5"
            >
              <div className="h-3 w-24 rounded bg-[#E2E8F0]" />
              <div className="mt-4 h-7 w-16 rounded bg-[#E2E8F0]" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard(activeRole)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : dashboard ? (
        <>
          {/* STUDENT DASHBOARD */}
          {dashboard.role === "STUDENT" && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Overall Score"
                  value={`${dashboard.overall?.overall_percentage ?? 0}%`}
                  hint={`${dashboard.overall?.total_score ?? 0} / ${dashboard.overall?.total_marks ?? 0} marks`}
                />
                <KpiCard
                  label="Exams Completed"
                  value={dashboard.overall?.exams_completed ?? 0}
                  hint="Released & evaluated assessments"
                />
                <KpiCard
                  label="Attendance"
                  value={`${dashboard.attendance?.percentage ?? 0}%`}
                  hint={
                    dashboard.attendance?.is_demo
                      ? "Demo Mode — Sample Preview"
                      : dashboard.attendance?.label || "Current semester"
                  }
                  accent="text-[#1E3A8A]"
                />
                <KpiCard
                  label="Unread Alerts"
                  value={dashboard.unread_notifications ?? 0}
                  hint="Institutional notifications"
                />
              </section>

              <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#64748B]">
                      Recent Approved Results
                    </h3>
                    <Link
                      href="/portal/student/results"
                      className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                    >
                      View all & PDF
                    </Link>
                  </div>
                  {dashboard.recent_results && dashboard.recent_results.length > 0 ? (
                    <div className="space-y-2.5">
                      {dashboard.recent_results.slice(0, 5).map((res) => (
                        <div
                          key={res.exam_id}
                          className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0F2942]">
                              {res.exam_title}
                            </p>
                            <p className="text-xs text-[#64748B]">
                              {res.subject_code || res.exam_type || "Assessment"}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono font-bold text-[#0F2942]">
                              {res.total_score}/{res.total_marks}
                            </p>
                            <p className="text-xs text-[#64748B]">
                              {res.percentage}%
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-xs text-[#64748B]">
                      No released exam results yet.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#64748B]">
                      Upcoming Exams & Events
                    </h3>
                    <Bell className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                  </div>
                  {(dashboard.upcoming_exams && dashboard.upcoming_exams.length > 0) ||
                  (dashboard.upcoming_events && dashboard.upcoming_events.length > 0) ? (
                    <div className="space-y-2.5">
                      {(dashboard.upcoming_exams ?? []).slice(0, 3).map((ex) => (
                        <div
                          key={`ex-${ex.id}`}
                          className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm"
                        >
                          <span className="truncate font-medium text-[#0F172A]">
                            {ex.title}
                          </span>
                          <span className="ml-2 shrink-0 rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A8A]">
                            {ex.exam_type || "EXAM"}
                          </span>
                        </div>
                      ))}
                      {(dashboard.upcoming_events ?? []).slice(0, 3).map((ev) => (
                        <div
                          key={`ev-${ev.id}`}
                          className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm"
                        >
                          <span className="truncate font-medium text-[#0F172A]">
                            {ev.title}
                          </span>
                          <span className="ml-2 shrink-0 font-mono text-xs text-[#64748B]">
                            {ev.event_date || ev.start_date || "Scheduled"}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-xs text-[#64748B]">
                      No upcoming exams or calendar events.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* TEACHER DASHBOARD */}
          {dashboard.role === "TEACHER" && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Assigned Classes"
                  value={dashboard.assigned_classes_count ?? 0}
                  hint={formatDepartmentLabel(dashboard.department)}
                />
                <KpiCard
                  label="Total Exams"
                  value={dashboard.total_exams ?? 0}
                  hint={`${dashboard.published_exams ?? 0} published`}
                />
                <KpiCard
                  label="Released Results"
                  value={dashboard.released_exams ?? 0}
                  hint="Visible to students"
                  accent="text-emerald-700"
                />
                <KpiCard
                  label="Pending Evaluations"
                  value={dashboard.pending_evaluation_attempts ?? 0}
                  hint="Attempts awaiting review"
                  accent="text-amber-700"
                />
              </section>

              <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-[#64748B]">
                  Recent Exams Overview
                </h3>
                {dashboard.recent_exams && dashboard.recent_exams.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={dashboard.recent_exams.map((ex) => ({
                          name:
                            ex.title.length > 18
                              ? `${ex.title.slice(0, 18)}...`
                              : ex.title,
                          maxMarks: ex.total_marks ?? 0,
                          attempts: ex.attempts_count ?? ex.completed_count ?? 0,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748B" }} />
                        <YAxis tick={{ fontSize: 12, fill: "#64748B" }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="maxMarks" name="Total Marks" fill="#0F2942" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="attempts" name="Attempts" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-8 text-center text-xs text-[#64748B]">
                    No exams created yet.
                  </p>
                )}
              </section>
            </div>
          )}

          {/* HOD DASHBOARD */}
          {dashboard.role === "HOD" && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Department Students"
                  value={dashboard.students_count ?? 0}
                  hint={formatDepartmentLabel(dashboard.department)}
                />
                <KpiCard
                  label="Department Teachers"
                  value={dashboard.teachers_count ?? 0}
                  hint={`${dashboard.class_groups_count ?? 0} class groups`}
                />
                <KpiCard
                  label="Department Exams"
                  value={dashboard.exams_count ?? 0}
                  hint={`${dashboard.released_exams_count ?? 0} results released`}
                />
                <KpiCard
                  label="Feedback Avg Rating"
                  value={
                    dashboard.feedback_avg_rating != null
                      ? `${Number(dashboard.feedback_avg_rating).toFixed(1)} / 5`
                      : "—"
                  }
                  hint={`${dashboard.feedback_count ?? 0} total submissions`}
                  accent="text-[#1E3A8A]"
                />
              </section>

              <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-[#64748B]">
                  Department Assessments
                </h3>
                {dashboard.recent_exams && dashboard.recent_exams.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={dashboard.recent_exams.map((ex) => ({
                          name:
                            ex.title.length > 18
                              ? `${ex.title.slice(0, 18)}...`
                              : ex.title,
                          totalMarks: ex.total_marks ?? 0,
                          attempts: ex.attempts_count ?? 0,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748B" }} />
                        <YAxis tick={{ fontSize: 12, fill: "#64748B" }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="totalMarks" name="Total Marks" fill="#0F2942" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="attempts" name="Attempts" fill="#0284C7" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-8 text-center text-xs text-[#64748B]">
                    No department exams found yet.
                  </p>
                )}
              </section>
            </div>
          )}

          {/* PRINCIPAL DASHBOARD */}
          {dashboard.role === "PRINCIPAL" && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Departments"
                  value={dashboard.totals?.departments ?? 11}
                  hint={dashboard.college_name || "VIIT (Autonomous)"}
                />
                <KpiCard
                  label="Total Students"
                  value={dashboard.totals?.students ?? 0}
                  hint={`${dashboard.totals?.teachers ?? 0} faculty members`}
                />
                <KpiCard
                  label="Total Exams"
                  value={dashboard.totals?.exams ?? 0}
                  hint={`${dashboard.totals?.released_exams ?? 0} released`}
                />
                <KpiCard
                  label="Avg Feedback Rating"
                  value={
                    dashboard.feedback?.avg_rating != null
                      ? `${Number(dashboard.feedback.avg_rating).toFixed(1)} / 5`
                      : "—"
                  }
                  hint={`${dashboard.feedback?.total_entries ?? 0} feedback entries`}
                  accent="text-[#1E3A8A]"
                />
              </section>

              <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#64748B]">
                    Department-wise Enrollment & Faculty
                  </h3>
                  <Link
                    href="/portal/principal/departments"
                    className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                  >
                    View all departments
                  </Link>
                </div>
                {dashboard.department_breakdown &&
                dashboard.department_breakdown.length > 0 ? (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashboard.department_breakdown}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#64748B" }} />
                        <YAxis tick={{ fontSize: 12, fill: "#64748B" }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="students_count" name="Students" fill="#0F2942" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="teachers_count" name="Teachers" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="exams_count" name="Exams" fill="#0D9488" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-8 text-center text-xs text-[#64748B]">
                    No department breakdown data available.
                  </p>
                )}
              </section>
            </div>
          )}

          {/* ADMIN DASHBOARD */}
          {dashboard.role === "ADMIN" && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard label="Total Users" value={dashboard.totals?.users ?? 0} />
                <KpiCard label="Departments" value={dashboard.totals?.departments ?? 11} />
                <KpiCard label="Exams" value={dashboard.totals?.exams ?? 0} />
                <KpiCard label="Questions" value={dashboard.totals?.questions ?? 0} />
                <KpiCard label="Report Jobs" value={dashboard.totals?.report_jobs ?? 0} />
              </section>

              {dashboard.system_config && (
                <section className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-3 text-xs shadow-sm">
                  <span className="font-bold uppercase tracking-wider text-[#64748B]">
                    System Config:
                  </span>
                  <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-[#0F2942] ring-1 ring-[#E2E8F0]">
                    Demo Mode: {dashboard.system_config.demo_mode ? "ON" : "OFF"}
                  </span>
                  <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-[#0F2942] ring-1 ring-[#E2E8F0]">
                    Attendance: {dashboard.system_config.attendance_provider || "demo"}
                  </span>
                  <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-[#0F2942] ring-1 ring-[#E2E8F0]">
                    OCR: {dashboard.system_config.enable_ocr ? "Enabled" : "Disabled"}
                  </span>
                  <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-[#0F2942] ring-1 ring-[#E2E8F0]">
                    Judge0: {dashboard.system_config.judge0_mode || "demo"}
                  </span>
                  <Link
                    href="/portal/admin/system"
                    className="ml-auto font-semibold text-[#1E3A8A] hover:underline"
                  >
                    Configure
                  </Link>
                </section>
              )}

              <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                  <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-[#64748B]">
                    Users by Role
                  </h3>
                  {adminRoleChartData.length > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={adminRoleChartData}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            outerRadius={85}
                            label
                          >
                            {adminRoleChartData.map((_, idx) => (
                              <Cell
                                key={`cell-${idx}`}
                                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-[#64748B]">
                      No user role breakdown available.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#64748B]">
                      Recent Audit Events
                    </h3>
                    <Link
                      href="/portal/admin/audit"
                      className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                    >
                      View all logs
                    </Link>
                  </div>
                  {dashboard.recent_audit_logs &&
                  dashboard.recent_audit_logs.length > 0 ? (
                    <div className="space-y-2">
                      {dashboard.recent_audit_logs.slice(0, 6).map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-[#0F2942]">
                              {log.action}
                            </span>
                            <span className="ml-2 text-[#64748B]">
                              by {log.actor_login_id || log.actor || "system"}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-[#64748B]">
                            {log.target_type || ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-[#64748B]">
                      No recent audit logs.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}
        </>
      ) : null}

      {/* Portal Modules Quick Links */}
      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#64748B]">
          Portal Modules
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {moduleLinks.map((item) => {
            const Icon = getModuleIcon(item.href);
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className="group flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm transition-colors hover:border-[#1E3A8A]"
              >
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0] group-hover:text-[#1E3A8A]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F2942] group-hover:text-[#1E3A8A]">
                      {item.label}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                      {item.description}
                    </p>
                  </div>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A]">
                  <span>Open module</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
