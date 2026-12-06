"use client";

import { PortalShell } from "@/components/PortalShell";
import { FeedbackPortal } from "@/components/FeedbackPortal";

export default function PrincipalFeedbackPage() {
  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Institutional Feedback"
      subtitle="Review all student feedback across departments and categories"
    >
      <FeedbackPortal role="PRINCIPAL" />
    </PortalShell>
  );
}
