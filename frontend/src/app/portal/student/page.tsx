"use client";

import { PortalShell } from "@/components/PortalShell";
import { RoleDashboardView } from "@/components/RoleDashboardView";

export default function StudentDashboardPage() {
  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Student Dashboard"
      subtitle="Courses, attendance, coding labs, and academic assessments"
    >
      <RoleDashboardView
        quickLinks={[
          {
            label: "Account Security",
            description: "Update your institutional password and manage credentials.",
            href: "/change-password",
          },
        ]}
        upcomingModules={[
          {
            title: "Courses & Study Materials",
            phase: "P2",
            description: "Access subject syllabi, lecture notes, and reference materials.",
          },
          {
            title: "Attendance Tracker",
            phase: "P2",
            description: "View subject-wise attendance percentage and daily logs.",
          },
          {
            title: "Online Exams & Results",
            phase: "P3",
            description: "Attempt scheduled MCQ/subjective exams and review scorecards.",
          },
          {
            title: "Coding Labs (Judge0)",
            phase: "P4",
            description: "Solve programming assignments with live test-case evaluation.",
          },
          {
            title: "Academic Calendar & Timetable",
            phase: "P2",
            description: "View weekly class schedule and institutional exam dates.",
          },
        ]}
      />
    </PortalShell>
  );
}
