"use client";

import { PortalShell } from "@/components/PortalShell";
import { TimetableManager } from "@/components/TimetableManager";

export default function TeacherTimetablePage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Teaching Schedule"
      subtitle="View your weekly and daily assigned classes and rooms"
    >
      <TimetableManager role="TEACHER" />
    </PortalShell>
  );
}
