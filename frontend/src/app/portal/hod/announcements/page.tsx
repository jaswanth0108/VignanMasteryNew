"use client";

import { PortalShell } from "@/components/PortalShell";
import { AnnouncementsBoard } from "@/components/AnnouncementsBoard";

export default function HodAnnouncementsPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Announcements"
      subtitle="Create, schedule, publish, and archive department-level notices"
    >
      <AnnouncementsBoard role="HOD" />
    </PortalShell>
  );
}
