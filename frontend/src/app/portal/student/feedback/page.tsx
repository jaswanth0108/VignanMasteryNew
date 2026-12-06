"use client";

import { PortalShell } from "@/components/PortalShell";
import { FeedbackPortal } from "@/components/FeedbackPortal";

export default function StudentFeedbackPage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Student Feedback"
      subtitle="Submit confidential or anonymous feedback across 7 categories"
    >
      <FeedbackPortal role="STUDENT" />
    </PortalShell>
  );
}
