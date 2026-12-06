"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  Code2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Settings,
  ShieldAlert,
  Trophy,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { LogoPlaceholder } from "@/components/LogoPlaceholder";
import { SiteFooter } from "@/components/SiteFooter";
import {
  apiGet,
  clearAuthSession,
  fetchMe,
  getAuthToken,
  getPortalPathForRole,
  getStoredUser,
  logout,
  type AuthUser,
  type UserRole,
} from "@/lib/api";
import { DESIGN_TOKENS } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  upcomingPhase?: string;
}

const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  STUDENT: [
    { label: "Dashboard", href: "/portal/student", icon: LayoutDashboard },
    { label: "Profile", href: "/portal/student/profile", icon: User },
    { label: "Attendance", href: "/portal/student/attendance", icon: CheckSquare },
    { label: "Timetable", href: "/portal/student/timetable", icon: Calendar },
    { label: "Calendar", href: "/portal/student/calendar", icon: Calendar },
    { label: "Exams", href: "/portal/student/exams", icon: FileText },
    { label: "Contests", href: "/portal/student/contests", icon: Trophy },
    { label: "Practice Compiler", href: "/portal/student/compiler", icon: Code2 },
    { label: "Results & Report Card", href: "/portal/student/results", icon: Award },
    { label: "Materials", href: "/portal/student/materials", icon: BookOpen },
    { label: "Announcements", href: "/portal/student/announcements", icon: Megaphone },
    { label: "Feedback", href: "/portal/student/feedback", icon: MessageSquare },
  ],
  TEACHER: [
    { label: "Dashboard", href: "/portal/teacher", icon: LayoutDashboard },
    { label: "Students", href: "/portal/teacher/students", icon: GraduationCap },
    { label: "Import Students", href: "/portal/teacher/import", icon: FileSpreadsheet },
    { label: "Question Bank", href: "/portal/teacher/questionbank", icon: BookOpen },
    { label: "Exams & Contests", href: "/portal/teacher/exams", icon: FileText },
    { label: "Reports", href: "/portal/teacher/reports", icon: BarChart3 },
    { label: "Timetable", href: "/portal/teacher/timetable", icon: Calendar },
    { label: "Materials", href: "/portal/teacher/materials", icon: BookOpen },
    { label: "Announcements", href: "/portal/teacher/announcements", icon: Megaphone },
  ],
  HOD: [
    { label: "Dashboard", href: "/portal/hod", icon: LayoutDashboard },
    { label: "Students", href: "/portal/hod/students", icon: GraduationCap },
    { label: "Teachers", href: "/portal/hod/teachers", icon: Users },
    { label: "Import Students", href: "/portal/hod/import", icon: FileSpreadsheet },
    { label: "Reports", href: "/portal/hod/reports", icon: BarChart3 },
    { label: "Timetable", href: "/portal/hod/timetable", icon: Calendar },
    { label: "Calendar", href: "/portal/hod/calendar", icon: Calendar },
    { label: "Announcements", href: "/portal/hod/announcements", icon: Megaphone },
    { label: "Feedback", href: "/portal/hod/feedback", icon: MessageSquare },
  ],
  PRINCIPAL: [
    { label: "Dashboard", href: "/portal/principal", icon: LayoutDashboard },
    { label: "Departments", href: "/portal/principal/departments", icon: Building2 },
    { label: "Reports", href: "/portal/principal/reports", icon: BarChart3 },
    { label: "Timetable", href: "/portal/principal/timetable", icon: Calendar },
    { label: "Calendar", href: "/portal/principal/calendar", icon: Calendar },
    { label: "Announcements", href: "/portal/principal/announcements", icon: Megaphone },
    { label: "Feedback", href: "/portal/principal/feedback", icon: MessageSquare },
  ],
  ADMIN: [
    { label: "Dashboard", href: "/portal/admin", icon: LayoutDashboard },
    { label: "Users", href: "/portal/admin/users", icon: Users },
    { label: "Academics", href: "/portal/admin/academics", icon: Building2 },
    { label: "Import Students", href: "/portal/admin/import", icon: FileSpreadsheet },
    { label: "Reports", href: "/portal/admin/reports", icon: BarChart3 },
    { label: "Timetable", href: "/portal/admin/timetable", icon: Calendar },
    { label: "Calendar", href: "/portal/admin/calendar", icon: Calendar },
    { label: "Announcements", href: "/portal/admin/announcements", icon: Megaphone },
    { label: "Feedback", href: "/portal/admin/feedback", icon: MessageSquare },
    { label: "Audit Logs", href: "/portal/admin/audit", icon: ShieldAlert },
    { label: "System & Health", href: "/portal/admin/system", icon: Settings },
  ],
};

export interface PortalShellProps {
  requiredRole?: UserRole | UserRole[];
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function PortalShell({
  requiredRole,
  title,
  subtitle,
  children,
}: PortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function fetchUnreadCount() {
      try {
        const res = await apiGet<{ unread_count?: number; count?: number }>(
          "/api/notifications/unread-count/"
        );
        if (!active) return;
        const count =
          typeof res.unread_count === "number"
            ? res.unread_count
            : typeof res.count === "number"
              ? res.count
              : 0;
        setUnreadCount(count);
      } catch {
        // Fail silently if unauthenticated or endpoint is unavailable
      }
    }

    void fetchUnreadCount();
    return () => {
      active = false;
    };
  }, [user, pathname]);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const token = getAuthToken();
      const cached = getStoredUser();

      if (!token && !cached) {
        if (active) {
          setCheckingAuth(false);
          router.replace("/login");
        }
        return;
      }

      if (cached && active) {
        setUser(cached);
      }

      try {
        const freshUser = await fetchMe();
        if (!active) return;

        if (requiredRole) {
          const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
          if (!allowed.includes(freshUser.role)) {
            router.replace(getPortalPathForRole(freshUser.role));
            return;
          }
        }

        setUser(freshUser);
        setCheckingAuth(false);
      } catch {
        if (!active) return;
        clearAuthSession();
        setCheckingAuth(false);
        router.replace("/login");
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, [requiredRole, router]);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  if (checkingAuth && !user) {
    return (
      <div className="flex min-h-[calc(100vh-37px)] items-center justify-center bg-[#F8FAFC]">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4 text-sm text-[#64748B] shadow-sm">
          Verifying institutional session...
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (requiredRole) {
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (!allowed.includes(user.role)) {
      return null;
    }
  }

  const navItems = ROLE_NAV_ITEMS[user.role] || [];

  return (
    <div className="flex min-h-[calc(100vh-37px)] bg-[#F8FAFC] text-[#0F172A]">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#E2E8F0] bg-[#FFFFFF] transition-transform lg:static lg:translate-x-0",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-4">
          <Link href={getPortalPathForRole(user.role)} className="flex items-center gap-2.5">
            <LogoPlaceholder className="h-10 w-16" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#0F2942]">
                {DESIGN_TOKENS.institution.shortName} Mastery
              </p>
              <p className="truncate font-mono text-[11px] text-[#64748B]">
                {user.role} PORTAL
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Portal navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isUpcoming = Boolean(item.upcomingPhase);
            const isDashboardRoot = item.href === `/portal/${user.role.toLowerCase()}`;
            const isActive =
              !isUpcoming &&
              (pathname === item.href ||
                (!isDashboardRoot && pathname.startsWith(`${item.href}/`)));

            if (isUpcoming) {
              return (
                <div
                  key={item.label}
                  className="flex cursor-not-allowed items-center justify-between rounded-md px-3 py-2 text-sm text-[#64748B]/70"
                  title={`Scheduled for ${item.upcomingPhase}`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <span className="rounded bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                    {item.upcomingPhase}
                  </span>
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[#0F2942] text-white"
                    : "text-[#0F172A] hover:bg-[#F8FAFC] hover:text-[#1E3A8A]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] p-3">
          <Link
            href="/change-password"
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname === "/change-password"
                ? "bg-[#0F2942] text-white"
                : "text-[#0F172A] hover:bg-[#F8FAFC] hover:text-[#1E3A8A]"
            )}
          >
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Change Password</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#FFFFFF]">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-md border border-[#E2E8F0] p-1.5 text-[#0F172A] hover:bg-[#F8FAFC] lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold text-[#0F2942] sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="truncate text-xs text-[#64748B]">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <Link
                href="/portal/notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F2942] transition-colors hover:border-[#1E3A8A] hover:bg-white"
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : "Notifications"
                }
                title="Notifications"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#1E3A8A] px-1 py-0.5 font-mono text-[10px] font-bold leading-none text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold text-[#0F172A]">{user.full_name}</p>
                <p className="font-mono text-xs text-[#64748B]">{user.login_id}</p>
              </div>
              <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-semibold text-[#0F2942]">
                {user.role}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
