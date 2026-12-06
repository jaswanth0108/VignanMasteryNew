"use client";

import { PortalShell } from "@/components/PortalShell";
import { RoleDashboardView } from "@/components/RoleDashboardView";

export default function TeacherDashboardPage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Teacher Dashboard"
      subtitle="Class management, student imports, question bank, and assessments"
    >
      <RoleDashboardView
        quickLinks={[
          {
            label: "Import Students (Excel)",
            description:
              "Upload .xlsx rosters, map columns, validate rows, and import into assigned classes.",
            href: "/portal/teacher/import",
          },
          {
            label: "Account Security",
            description: "Update your institutional password.",
            href: "/change-password",
          },
        ]}
        upcomingModules={[
          {
            title: "My Classes & Rosters",
            phase: "P2",
            description: "View assigned sections, subjects, and student profiles.",
          },
          {
            title: "Attendance Marking",
            phase: "P2",
            description: "Mark period-wise attendance and export class summaries.",
          },
          {
            title: "Question Bank & Exams",
            phase: "P3",
            description: "Author MCQ/coding questions and schedule class assessments.",
          },
          {
            title: "Study Materials",
            phase: "P2",
            description: "Publish lecture slides, lab manuals, and reading resources.",
          },
        ]}
      />
    </PortalShell>
  );
}
