"use client";

import { PortalShell } from "@/components/PortalShell";
import { RoleDashboardView } from "@/components/RoleDashboardView";

export default function AdminDashboardPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Admin Dashboard"
      subtitle="Institutional configuration, user management, academic structure, and audit logs"
    >
      <RoleDashboardView
        quickLinks={[
          {
            label: "Users & Roles",
            description:
              "Search, create, edit, activate/deactivate accounts and reset passwords.",
            href: "/portal/admin/users",
          },
          {
            label: "Academics & Departments",
            description:
              "Manage 11 departments, HOD assignments, academic years, courses, and classes.",
            href: "/portal/admin/academics",
          },
          {
            label: "Excel Student Import",
            description:
              "Bulk import students across any department with row-level validation.",
            href: "/portal/admin/import",
          },
          {
            label: "Audit Logs",
            description:
              "Inspect filterable institutional security and administrative audit trails.",
            href: "/portal/admin/audit",
          },
        ]}
        upcomingModules={[
          {
            title: "System Configuration",
            phase: "P2",
            description: "Configure demo mode, OCR toggle, and leaderboard policies.",
          },
          {
            title: "Notifications & Broadcasts",
            phase: "P2",
            description: "Send institutional announcements and manage SMTP alerts.",
          },
        ]}
      />
    </PortalShell>
  );
}
