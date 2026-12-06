"use client";

import { PortalShell } from "@/components/PortalShell";
import { RoleDashboardView } from "@/components/RoleDashboardView";

export default function PrincipalDashboardPage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Principal Dashboard"
      subtitle="Institution-wide academic oversight, department summaries, and reports"
    >
      <RoleDashboardView
        quickLinks={[
          {
            label: "Account Security",
            description: "Update your institutional password.",
            href: "/change-password",
          },
        ]}
        upcomingModules={[
          {
            title: "Institution-Wide Analytics",
            phase: "P5",
            description: "Cross-department attendance, coding mastery, and exam metrics.",
          },
          {
            title: "Department Summaries",
            phase: "P2",
            description: "Inspect all 11 academic departments, HODs, and enrollments.",
          },
          {
            title: "Exam & Compliance Oversight",
            phase: "P3",
            description: "Review institutional exam schedules and audit summaries.",
          },
        ]}
      />
    </PortalShell>
  );
}
