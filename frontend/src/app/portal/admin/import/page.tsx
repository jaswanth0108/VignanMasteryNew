"use client";

import { ExcelImportWizard } from "@/components/ExcelImportWizard";
import { PortalShell } from "@/components/PortalShell";

export default function AdminStudentImportPage() {
  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Bulk Student Import"
      subtitle="Upload, validate, and import student rosters across all departments"
    >
      <ExcelImportWizard
        roleLabel="Admin"
        scopeDescription="Institutional scope: you may import students into any department, academic year, and class section."
      />
    </PortalShell>
  );
}
