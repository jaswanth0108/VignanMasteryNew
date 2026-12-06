"use client";

import { AnalyticsReportView } from "@/components/AnalyticsReportView";
import { PortalShell } from "@/components/PortalShell";

export default function AdminReportsPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="System Analytics & Reports"
      subtitle="Institution-wide exam analytics, violation audits, and PDF/Excel report exports"
    >
      <AnalyticsReportView />
    </PortalShell>
  );
}
