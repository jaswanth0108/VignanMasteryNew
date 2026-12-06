"use client";

import { PortalShell } from "@/components/PortalShell";
import { TimetableManager } from "@/components/TimetableManager";

export default function StudentTimetablePage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Class Timetable"
      subtitle="View your published weekly and daily class schedule"
    >
      <TimetableManager role="STUDENT" />
    </PortalShell>
  );
}
