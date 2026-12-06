"use client";

import { PortalShell } from "@/components/PortalShell";
import { TimetableManager } from "@/components/TimetableManager";

export default function PrincipalTimetablePage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Institution Timetables"
      subtitle="Oversee department timetables, resolve conflicts, and publish schedules"
    >
      <TimetableManager role="PRINCIPAL" />
    </PortalShell>
  );
}
