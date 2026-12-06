export const DESIGN_TOKENS = {
  colors: {
    bgPrimary: "#FFFFFF",
    bgSurface: "#F8FAFC",
    primary: "#0F2942",
    primaryAccent: "#1E3A8A",
    borderSubtle: "#E2E8F0",
    textMuted: "#64748B",
    textPrimary: "#0F172A",
  },
  institution: {
    name: "Vignan's Institute of Information Technology (Autonomous)",
    shortName: "VIIT",
    platformName: "Vignan Mastery 2.0",
    demoBannerText: "DEMO DATA: Vignan Mastery 2.0 (Demo Environment)",
  },
} as const;

export interface PortalRoleConfig {
  id: "student" | "teacher" | "hod" | "principal" | "admin";
  title: string;
  identifierLabel: string;
  identifierExample: string;
  description: string;
  href: string;
}

export const PORTAL_ROLES: PortalRoleConfig[] = [
  {
    id: "student",
    title: "Student Portal",
    identifierLabel: "Registration No",
    identifierExample: "23L31A0501",
    description:
      "Access courses, attendance, coding labs, exams, results, and academic calendar.",
    href: "/login?role=student",
  },
  {
    id: "teacher",
    title: "Teacher Portal",
    identifierLabel: "Employee ID",
    identifierExample: "TCH-CSE-01",
    description:
      "Manage class rosters, attendance, question banks, evaluations, and study materials.",
    href: "/login?role=teacher",
  },
  {
    id: "hod",
    title: "HOD Portal",
    identifierLabel: "Employee ID",
    identifierExample: "HOD-CSE",
    description:
      "Oversee department timetable, faculty workload, student performance, and approvals.",
    href: "/login?role=hod",
  },
  {
    id: "principal",
    title: "Principal Portal",
    identifierLabel: "Employee ID",
    identifierExample: "PRIN001",
    description:
      "Institution-wide analytics, department summaries, exam oversight, and reports.",
    href: "/login?role=principal",
  },
  {
    id: "admin",
    title: "Admin Portal",
    identifierLabel: "College Code / Admin ID",
    identifierExample: "ADMIN001",
    description:
      "Configure departments, academic years, bulk imports, system settings, and audit logs.",
    href: "/login?role=admin",
  },
];
