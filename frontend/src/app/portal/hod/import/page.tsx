"use client";

import { ExcelImportWizard } from "@/components/ExcelImportWizard";
import { PortalShell } from "@/components/PortalShell";

export default function HodStudentImportPage() {
  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Student Import"
      subtitle="Upload, validate, and import students for your department"
    >
      <ExcelImportWizard
        roleLabel="HOD"
        scopeDescription="Department scope: imported students must belong to your assigned department."
      />
    </PortalShell>
  );
}
