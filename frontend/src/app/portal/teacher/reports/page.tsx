"use client";

import { AnalyticsReportView } from "@/components/AnalyticsReportView";
import { PortalShell } from "@/components/PortalShell";

export default function TeacherReportsPage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Exam & Contest Reports"
      subtitle="Analyze student participation, per-question accuracy, violations, and export PDF/Excel reports"
    >
      <AnalyticsReportView />
    </PortalShell>
  );
}
