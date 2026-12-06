"use client";

import { AnalyticsReportView } from "@/components/AnalyticsReportView";
import { PortalShell } from "@/components/PortalShell";

export default function PrincipalReportsPage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Institution Analytics & Reports"
      subtitle="Cross-department exam & contest performance, class comparisons, and exportable reports"
    >
      <AnalyticsReportView />
    </PortalShell>
  );
}
