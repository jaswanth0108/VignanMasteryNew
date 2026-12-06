"use client";

import { PortalShell } from "@/components/PortalShell";
import { AnnouncementsBoard } from "@/components/AnnouncementsBoard";

export default function StudentAnnouncementsPage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Announcements"
      subtitle="College, department, class, and exam notices"
    >
      <AnnouncementsBoard role="STUDENT" />
    </PortalShell>
  );
}
