"use client";

import { PortalShell } from "@/components/PortalShell";
import { AnnouncementsBoard } from "@/components/AnnouncementsBoard";

export default function PrincipalAnnouncementsPage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Institutional Announcements"
      subtitle="Publish college-wide notices and review department communications"
    >
      <AnnouncementsBoard role="PRINCIPAL" />
    </PortalShell>
  );
}
