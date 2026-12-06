"use client";

import { ExcelImportWizard } from "@/components/ExcelImportWizard";
import { PortalShell } from "@/components/PortalShell";

export default function TeacherStudentImportPage() {
  return (
    <PortalShell
      requiredRole="TEACHER"
      title="Class Student Import"
      subtitle="Upload, validate, and import students into your assigned classes"
    >
      <ExcelImportWizard
        roleLabel="Teacher"
        scopeDescription="Class scope: you may only import students into class sections assigned to you."
      />
    </PortalShell>
  );
}
