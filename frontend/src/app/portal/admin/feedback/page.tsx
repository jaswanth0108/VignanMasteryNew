"use client";

import { PortalShell } from "@/components/PortalShell";
import { FeedbackPortal } from "@/components/FeedbackPortal";

export default function AdminFeedbackPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Feedback Oversight"
      subtitle="Filter and review student feedback across the institution"
    >
      <FeedbackPortal role="ADMIN" />
    </PortalShell>
  );
}
