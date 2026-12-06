"use client";

import { AnalyticsReportView } from "@/components/AnalyticsReportView";
import { PortalShell } from "@/components/PortalShell";

export default function HodReportsPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Reports & Analytics"
      subtitle="Department-scoped exam analytics, class comparisons, proctoring violations, and PDF/Excel exports"
    >
      <AnalyticsReportView />
    </PortalShell>
  );
}
