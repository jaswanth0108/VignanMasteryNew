"use client";

import { PortalShell } from "@/components/PortalShell";
import { CalendarView } from "@/components/CalendarView";

export default function AdminCalendarPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Academic Calendar Administration"
      subtitle="Create and manage institutional and departmental calendar events"
    >
      <CalendarView role="ADMIN" />
    </PortalShell>
  );
}
