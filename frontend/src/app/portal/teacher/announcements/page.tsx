"use client";

import { PortalShell } from "@/components/PortalShell";
import { AnnouncementsBoard } from "@/components/AnnouncementsBoard";

export default function TeacherAnnouncementsPage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Announcements"
      subtitle="Publish class-level notices and view institutional updates"
    >
      <AnnouncementsBoard role="TEACHER" />
    </PortalShell>
  );
}
