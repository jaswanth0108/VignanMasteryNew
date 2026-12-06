"use client";

import { PortalShell } from "@/components/PortalShell";
import { MaterialsLibrary } from "@/components/MaterialsLibrary";

export default function StudentMaterialsPage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Courses & Study Materials"
      subtitle="Search, filter by subject, and download published lecture notes and lab manuals"
    >
      <MaterialsLibrary role="STUDENT" />
    </PortalShell>
  );
}
