"use client";

import { PortalShell } from "@/components/PortalShell";
import { AnnouncementsBoard } from "@/components/AnnouncementsBoard";

export default function AdminAnnouncementsPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Institutional Announcements"
      subtitle="Manage college-wide, department, and class announcements"
    >
      <AnnouncementsBoard role="ADMIN" />
    </PortalShell>
  );
}
