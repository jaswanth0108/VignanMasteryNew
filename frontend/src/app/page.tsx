"use client";

import { useState } from "react";
import { BookOpen, CalendarDays, LayoutDashboard, Users, ClipboardList, BarChart3, Bell, ShieldCheck } from "lucide-react";

const roles = ["Student", "Teacher", "HOD", "Principal", "Admin"] as const;
type Role = (typeof roles)[number];
const roleLinks: Record<Role, string[]> = {
  Student: ["Dashboard", "My timetable", "Attendance", "Exams & contests", "Study materials", "Announcements"],
  Teacher: ["Dashboard", "My classes", "Question bank", "Exams", "Reports", "Study materials"],
  HOD: ["Dashboard", "Department students", "Teachers & subjects", "Timetable", "Reports", "Feedback"],
  Principal: ["Dashboard", "Departments", "Exam monitoring", "Timetables", "Reports", "Feedback"],
  Admin: ["Dashboard", "Users & departments", "Academic structure", "Timetables", "Imports", "Audit & health"],
};

export default function Home() {
  const [role, setRole] = useState<Role>("Student");
  const links = roleLinks[role];
  const Icon = role === "Student" ? BookOpen : role === "Teacher" ? ClipboardList : role === "HOD" ? Users : role === "Principal" ? BarChart3 : ShieldCheck;
  return <>
    <div className="demo-banner">DEMO DATA · SAMPLE RECORDS · NOT OFFICIAL COLLEGE DATA</div>
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">VIGNAN MASTERY<br />2.0</div>
        <div className="placeholder-logo">OFFICIAL LOGO PLACEHOLDER</div>
        <div className="nav-label">Workspace</div>
        <nav className="nav-scroll" aria-label={`${role} navigation`}>
          {links.map((item, index) => <a className={`nav-link ${index === 0 ? "active" : ""}`} href="#workspace" key={item}>{index === 0 ? <LayoutDashboard size={16} /> : index === 1 ? <Users size={16} /> : index === 2 ? <BookOpen size={16} /> : index === 3 ? <CalendarDays size={16} /> : index === 4 ? <BarChart3 size={16} /> : <Bell size={16} />}<span style={{ marginLeft: 9 }}>{item}</span></a>)}
        </nav>
      </aside>
      <main className="main" id="workspace">
        <div className="topline"><div className="eyebrow">VIIT · Academic workspace</div><label className="eyebrow">Demo portal <select className="role-select" aria-label="Choose demo role" value={role} onChange={event => setRole(event.target.value as Role)}>{roles.map(value => <option key={value}>{value}</option>)}</select></label></div>
        <h1>{role} portal</h1>
        <p className="subhead">A unified academic workspace for Vignan Institute of Information Technology.</p>
        <section className="card" aria-label="Portal status">
          <div style={{ alignItems: "center", color: "var(--navy)", display: "flex", gap: 10, fontWeight: 700 }}><Icon size={20} /> P0 foundation preview</div>
          <div className="notice"><ShieldCheck color="var(--navy)" size={22} /><div><strong>Welcome to the demo workspace</strong><p>This portal shell and navigation are in place. Role-specific workflows are being delivered in phases. Sample data will remain clearly marked, and permissions will be enforced by the backend as each module is implemented.</p></div></div>
        </section>
      </main>
    </div>
  </>;
}
