"use client";

import { PortalShell } from "@/components/PortalShell";
import { CalendarView } from "@/components/CalendarView";

export default function StudentCalendarPage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Academic Calendar"
      subtitle="Semester dates, holidays, internal/external exams, and institutional events"
    >
      <CalendarView role="STUDENT" />
    </PortalShell>
  );
}
