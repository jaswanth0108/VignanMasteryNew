"use client";

import { PortalShell } from "@/components/PortalShell";
import { TimetableManager } from "@/components/TimetableManager";

export default function HodTimetablePage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Timetable"
      subtitle="Draft, validate conflicts, manage versions, and publish department timetables"
    >
      <TimetableManager role="HOD" />
    </PortalShell>
  );
}
