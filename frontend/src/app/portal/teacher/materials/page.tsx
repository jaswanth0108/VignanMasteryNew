"use client";

import { PortalShell } from "@/components/PortalShell";
import { MaterialsLibrary } from "@/components/MaterialsLibrary";

export default function TeacherMaterialsPage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Study Materials"
      subtitle="Upload, publish, and archive lecture slides, notes, and lab manuals for your classes"
    >
      <MaterialsLibrary role="TEACHER" />
    </PortalShell>
  );
}
