"use client";

import { PortalShell } from "@/components/PortalShell";
import { CalendarView } from "@/components/CalendarView";

export default function HodCalendarPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department & Academic Calendar"
      subtitle="View college-wide schedules and manage department events"
    >
      <CalendarView role="HOD" />
    </PortalShell>
  );
}
