"use client";

import { PortalShell } from "@/components/PortalShell";
import { RoleDashboardView } from "@/components/RoleDashboardView";

export default function HodDashboardPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="HOD Dashboard"
      subtitle="Department oversight, student imports, timetable, and faculty workload"
    >
      <RoleDashboardView
        quickLinks={[
          {
            label: "Department Student Import",
            description:
              "Bulk import students into your department's classes using the Excel Wizard.",
            href: "/portal/hod/import",
          },
          {
            label: "Account Security",
            description: "Update your institutional password.",
            href: "/change-password",
          },
        ]}
        upcomingModules={[
          {
            title: "Department Timetable",
            phase: "P2",
            description: "Manage section timetables and faculty slot allocations.",
          },
          {
            title: "Faculty & Student Oversight",
            phase: "P2",
            description: "Review department attendance trends and teacher assignments.",
          },
          {
            title: "Department Reports & Analytics",
            phase: "P5",
            description: "Export outcome attainment and exam performance reports.",
          },
        ]}
      />
    </PortalShell>
  );
}
