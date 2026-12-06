"use client";

import { PortalShell } from "@/components/PortalShell";
import { CalendarView } from "@/components/CalendarView";

export default function PrincipalCalendarPage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Institutional Academic Calendar"
      subtitle="Manage semester dates, holidays, exam schedules, and college events"
    >
      <CalendarView role="PRINCIPAL" />
    </PortalShell>
  );
}
