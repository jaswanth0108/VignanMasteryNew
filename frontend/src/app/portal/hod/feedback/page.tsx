"use client";

import { PortalShell } from "@/components/PortalShell";
import { FeedbackPortal } from "@/components/FeedbackPortal";

export default function HodFeedbackPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Feedback"
      subtitle="Review student feedback for your department"
    >
      <FeedbackPortal role="HOD" />
    </PortalShell>
  );
}
