"use client";

import { PortalShell } from "@/components/PortalShell";
import { TimetableManager } from "@/components/TimetableManager";

export default function AdminTimetablePage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Timetable Management"
      subtitle="Manage period slots, rooms/labs, draft versions, conflict checks, and publishing"
    >
      <TimetableManager role="ADMIN" />
    </PortalShell>
  );
}
