"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

type AcademicsTab = "departments" | "years" | "courses" | "classes" | "assignments";

interface Department {
  id: number;
  code: string;
  name: string;
  hod: number | null;
  hod_login_id: string | null;
  hod_name: string | null;
  student_count: number;
  teacher_count: number;
}

interface HodUser {
  id: number;
  login_id: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface AcademicYear {
  id: number;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

interface Semester {
  id: number;
  academic_year: number;
  academic_year_name: string;
  number: number;
  name: string;
  is_active: boolean;
}

interface Course {
  id: number;
  code: string;
  name: string;
  department: number | null;
  department_code: string | null;
}

interface Subject {
  id: number;
  code: string;
  name: string;
  department: number;
  department_code: string;
  semester: number | null;
  semester_name: string | null;
  credits: number;
}

interface ClassGroup {
  id: number;
  department: number;
  department_code: string;
  academic_year: number;
  academic_year_name: string;
  year_of_study: number;
  semester: number | null;
  semester_name: string | null;
  section: string;
  name: string;
  class_teacher: number | null;
  class_teacher_name: string | null;
}

interface TeacherOption {
  id: number;
  employee_id: string;
  full_name: string;
  department: number;
  department_code: string;
}

interface TeacherAssignment {
  id: number;
  teacher: number;
  teacher_employee_id: string;
  teacher_name: string;
  subject: number;
  subject_code: string;
  subject_name: string;
  class_group: number;
  class_group_name: string;
  is_active: boolean;
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export default function AdminAcademicsPage() {
  const [activeTab, setActiveTab] = useState<AcademicsTab>("departments");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [hodUsers, setHodUsers] = useState<HodUser[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroup[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);

  // HOD assignment modal
  const [hodModalDept, setHodModalDept] = useState<Department | null>(null);
  const [selectedHodId, setSelectedHodId] = useState<string>("");

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    label: string;
    endpoint: string;
  } | null>(null);

  // Quick-add form states
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");

  const [yearName, setYearName] = useState("");
  const [yearCurrent, setYearCurrent] = useState(false);
  const [semYearId, setSemYearId] = useState("");
  const [semNumber, setSemNumber] = useState("1");
  const [semName, setSemName] = useState("");

  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseDeptId, setCourseDeptId] = useState("");

  const [subjCode, setSubjCode] = useState("");
  const [subjName, setSubjName] = useState("");
  const [subjDeptId, setSubjDeptId] = useState("");
  const [subjSemId, setSubjSemId] = useState("");
  const [subjCredits, setSubjCredits] = useState("3");

  const [clsDeptId, setClsDeptId] = useState("");
  const [clsYearId, setClsYearId] = useState("");
  const [clsYearOfStudy, setClsYearOfStudy] = useState("1");
  const [clsSection, setClsSection] = useState("A");
  const [clsName, setClsName] = useState("");

  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [assignSubjectId, setAssignSubjectId] = useState("");
  const [assignClassId, setAssignClassId] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [
        deptsRes,
        hodsRes,
        yearsRes,
        semsRes,
        coursesRes,
        subjectsRes,
        classesRes,
        teachersRes,
        assignsRes,
      ] = await Promise.all([
        apiGet<Department[] | { results?: Department[] }>("/api/institution/departments/"),
        apiGet<HodUser[] | { results?: HodUser[] }>("/api/academics/leadership/?role=HOD"),
        apiGet<AcademicYear[] | { results?: AcademicYear[] }>("/api/academics/academic-years/"),
        apiGet<Semester[] | { results?: Semester[] }>("/api/academics/semesters/"),
        apiGet<Course[] | { results?: Course[] }>("/api/academics/courses/"),
        apiGet<Subject[] | { results?: Subject[] }>("/api/academics/subjects/"),
        apiGet<ClassGroup[] | { results?: ClassGroup[] }>("/api/academics/class-groups/"),
        apiGet<TeacherOption[] | { results?: TeacherOption[] }>("/api/academics/teachers/"),
        apiGet<TeacherAssignment[] | { results?: TeacherAssignment[] }>(
          "/api/academics/teacher-assignments/"
        ),
      ]);

      const deptList = unwrapList(deptsRes);
      const yearList = unwrapList(yearsRes);

      setDepartments(deptList);
      setHodUsers(unwrapList(hodsRes).filter((u) => u.role === "HOD" && u.is_active));
      setYears(yearList);
      setSemesters(unwrapList(semsRes));
      setCourses(unwrapList(coursesRes));
      setSubjects(unwrapList(subjectsRes));
      setClassGroups(unwrapList(classesRes));
      setTeachers(unwrapList(teachersRes));
      setAssignments(unwrapList(assignsRes));

      if (!semYearId && yearList[0]) setSemYearId(String(yearList[0].id));
      if (!clsYearId && yearList[0]) setClsYearId(String(yearList[0].id));
      if (!clsDeptId && deptList[0]) setClsDeptId(String(deptList[0].id));
      if (!subjDeptId && deptList[0]) setSubjDeptId(String(deptList[0].id));
      if (!courseDeptId && deptList[0]) setCourseDeptId(String(deptList[0].id));
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to load academic configuration."
      );
    } finally {
      setLoading(false);
    }
  }, [clsDeptId, clsYearId, courseDeptId, semYearId, subjDeptId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function runAction(fn: () => Promise<void>, successMessage: string) {
    setSubmitting(true);
    setError(null);
    setBanner(null);
    try {
      await fn();
      setBanner(successMessage);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignHod(e: React.FormEvent) {
    e.preventDefault();
    if (!hodModalDept) return;
    await runAction(async () => {
      await apiPost(`/api/institution/departments/${hodModalDept.id}/assign-hod/`, {
        hod_id: selectedHodId ? Number(selectedHodId) : null,
      });
      setHodModalDept(null);
    }, `Updated HOD assignment for ${hodModalDept.code}.`);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    await runAction(async () => {
      await apiDelete(deleteTarget.endpoint);
      setDeleteTarget(null);
    }, `Deleted ${deleteTarget.label}.`);
  }

  const tabs: { id: AcademicsTab; label: string; icon: typeof Building2 }[] = [
    { id: "departments", label: "Departments & HODs", icon: Building2 },
    { id: "years", label: "Years & Semesters", icon: Calendar },
    { id: "courses", label: "Courses & Subjects", icon: BookOpen },
    { id: "classes", label: "Classes & Sections", icon: GraduationCap },
    { id: "assignments", label: "Teacher Assignments", icon: Users },
  ];

  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Academics & Departments"
      subtitle="Configure institutional departments, academic years, courses, subjects, classes, and faculty mappings"
    >
      <div className="space-y-5">
        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors sm:text-sm",
                  activeTab === tab.id
                    ? "bg-[#0F2942] text-white"
                    : "text-[#0F172A] hover:bg-[#F8FAFC]"
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {banner && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner}</span>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] py-12 text-sm text-[#64748B]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading institutional academics...
          </div>
        ) : (
          <>
            {/* Tab 1: Departments & HOD Assignment */}
            {activeTab === "departments" && (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      await apiPost("/api/institution/departments/", {
                        code: deptCode.trim().toUpperCase(),
                        name: deptName.trim(),
                      });
                      setDeptCode("");
                      setDeptName("");
                    }, `Created department ${deptCode.trim().toUpperCase()}.`);
                  }}
                  className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:grid-cols-4"
                >
                  <input
                    type="text"
                    required
                    placeholder="Code (e.g. CSE)"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Department Full Name"
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    Add Department
                  </button>
                </form>

                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                  <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                    <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Code</th>
                        <th className="px-4 py-3 font-semibold">Department Name</th>
                        <th className="px-4 py-3 font-semibold">Assigned HOD</th>
                        <th className="px-4 py-3 font-semibold">Students / Faculty</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {departments.map((d) => (
                        <tr key={d.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 font-mono text-xs font-bold text-[#0F2942]">
                            {d.code}
                          </td>
                          <td className="px-4 py-3 font-medium text-[#0F172A]">{d.name}</td>
                          <td className="px-4 py-3 text-xs">
                            {d.hod_name ? (
                              <span className="font-medium text-[#0F2942]">
                                {d.hod_name} ({d.hod_login_id})
                              </span>
                            ) : (
                              <span className="text-[#64748B]">Unassigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#64748B]">
                            {d.student_count} students · {d.teacher_count} teachers
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setHodModalDept(d);
                                  setSelectedHodId(d.hod ? String(d.hod) : "");
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC]"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Assign HOD
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    label: `Department ${d.code}`,
                                    endpoint: `/api/institution/departments/${d.id}/`,
                                  })
                                }
                                className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                                title="Delete department"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 2: Academic Years & Semesters */}
            {activeTab === "years" && (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await apiPost("/api/academics/academic-years/", {
                          name: yearName.trim(),
                          is_current: yearCurrent,
                        });
                        setYearName("");
                        setYearCurrent(false);
                      }, `Created academic year ${yearName.trim()}.`);
                    }}
                    className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm"
                  >
                    <h3 className="text-sm font-bold text-[#0F2942]">Add Academic Year</h3>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        required
                        placeholder="e.g. 2026-27"
                        value={yearName}
                        onChange={(e) => setYearName(e.target.value)}
                        className="flex-1 rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={yearCurrent}
                          onChange={(e) => setYearCurrent(e.target.checked)}
                        />
                        Current Year
                      </label>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]"
                      >
                        Add Year
                      </button>
                    </div>
                  </form>

                  <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                    <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                      <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Academic Year</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {years.map((y) => (
                          <tr key={y.id}>
                            <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2942]">
                              {y.name}
                            </td>
                            <td className="px-4 py-2.5 text-xs">
                              {y.is_current ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                  Current
                                </span>
                              ) : (
                                <span className="text-[#64748B]">Archived / Past</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    label: `Academic Year ${y.name}`,
                                    endpoint: `/api/academics/academic-years/${y.id}/`,
                                  })
                                }
                                className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await apiPost("/api/academics/semesters/", {
                          academic_year: Number(semYearId),
                          number: Number(semNumber),
                          name: semName.trim(),
                          is_active: true,
                        });
                        setSemName("");
                      }, `Created semester ${semName.trim()}.`);
                    }}
                    className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm"
                  >
                    <h3 className="text-sm font-bold text-[#0F2942]">Add Semester</h3>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        required
                        value={semYearId}
                        onChange={(e) => setSemYearId(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      >
                        <option value="">Year</option>
                        {years.map((y) => (
                          <option key={y.id} value={String(y.id)}>
                            {y.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        required
                        value={semNumber}
                        onChange={(e) => setSemNumber(e.target.value)}
                        placeholder="Sem #"
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        value={semName}
                        onChange={(e) => setSemName(e.target.value)}
                        placeholder="e.g. Semester 1"
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]"
                    >
                      Add Semester
                    </button>
                  </form>

                  <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                    <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                      <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Year</th>
                          <th className="px-4 py-2.5 font-semibold">Semester</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {semesters.map((s) => (
                          <tr key={s.id}>
                            <td className="px-4 py-2.5 font-mono text-xs text-[#64748B]">
                              {s.academic_year_name}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-[#0F172A]">
                              #{s.number} — {s.name}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    label: `${s.academic_year_name} ${s.name}`,
                                    endpoint: `/api/academics/semesters/${s.id}/`,
                                  })
                                }
                                className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Courses & Subjects */}
            {activeTab === "courses" && (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await apiPost("/api/academics/courses/", {
                          code: courseCode.trim().toUpperCase(),
                          name: courseName.trim(),
                          department: courseDeptId ? Number(courseDeptId) : null,
                        });
                        setCourseCode("");
                        setCourseName("");
                      }, `Created course ${courseCode.trim().toUpperCase()}.`);
                    }}
                    className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm"
                  >
                    <h3 className="text-sm font-bold text-[#0F2942]">Add Course</h3>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        required
                        placeholder="Code (e.g. BTECH-CSE)"
                        value={courseCode}
                        onChange={(e) => setCourseCode(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Course Name"
                        value={courseName}
                        onChange={(e) => setCourseName(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                      <select
                        value={courseDeptId}
                        onChange={(e) => setCourseDeptId(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      >
                        <option value="">Dept (Optional)</option>
                        {departments.map((d) => (
                          <option key={d.id} value={String(d.id)}>
                            {d.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]"
                    >
                      Add Course
                    </button>
                  </form>

                  <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                    <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                      <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Code</th>
                          <th className="px-4 py-2.5 font-semibold">Course</th>
                          <th className="px-4 py-2.5 font-semibold">Dept</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {courses.map((c) => (
                          <tr key={c.id}>
                            <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#0F2942]">
                              {c.code}
                            </td>
                            <td className="px-4 py-2.5">{c.name}</td>
                            <td className="px-4 py-2.5 text-xs text-[#64748B]">
                              {c.department_code || "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    label: `Course ${c.code}`,
                                    endpoint: `/api/academics/courses/${c.id}/`,
                                  })
                                }
                                className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await apiPost("/api/academics/subjects/", {
                          code: subjCode.trim().toUpperCase(),
                          name: subjName.trim(),
                          department: Number(subjDeptId),
                          semester: subjSemId ? Number(subjSemId) : null,
                          credits: Number(subjCredits) || 3,
                        });
                        setSubjCode("");
                        setSubjName("");
                      }, `Created subject ${subjCode.trim().toUpperCase()}.`);
                    }}
                    className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm"
                  >
                    <h3 className="text-sm font-bold text-[#0F2942]">Add Subject</h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        placeholder="Code (e.g. CS301)"
                        value={subjCode}
                        onChange={(e) => setSubjCode(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Subject Title"
                        value={subjName}
                        onChange={(e) => setSubjName(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      />
                      <select
                        required
                        value={subjDeptId}
                        onChange={(e) => setSubjDeptId(e.target.value)}
                        className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                      >
                        <option value="">Department</option>
                        {departments.map((d) => (
                          <option key={d.id} value={String(d.id)}>
                            {d.code}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-2">
                        <select
                          value={subjSemId}
                          onChange={(e) => setSubjSemId(e.target.value)}
                          className="flex-1 rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                        >
                          <option value="">Semester (Opt)</option>
                          {semesters.map((s) => (
                            <option key={s.id} value={String(s.id)}>
                              {s.academic_year_name} - {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={subjCredits}
                          onChange={(e) => setSubjCredits(e.target.value)}
                          className="w-20 rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                          title="Credits"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]"
                    >
                      Add Subject
                    </button>
                  </form>

                  <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                    <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                      <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Code</th>
                          <th className="px-4 py-2.5 font-semibold">Subject</th>
                          <th className="px-4 py-2.5 font-semibold">Dept / Credits</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {subjects.map((s) => (
                          <tr key={s.id}>
                            <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#0F2942]">
                              {s.code}
                            </td>
                            <td className="px-4 py-2.5">{s.name}</td>
                            <td className="px-4 py-2.5 text-xs text-[#64748B]">
                              {s.department_code} · {s.credits} cr
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    label: `Subject ${s.code}`,
                                    endpoint: `/api/academics/subjects/${s.id}/`,
                                  })
                                }
                                className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Classes / Sections */}
            {activeTab === "classes" && (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      await apiPost("/api/academics/class-groups/", {
                        department: Number(clsDeptId),
                        academic_year: Number(clsYearId),
                        year_of_study: Number(clsYearOfStudy),
                        section: clsSection.trim().toUpperCase(),
                        name: clsName.trim(),
                      });
                      setClsName("");
                    }, `Created class group ${clsName.trim()}.`);
                  }}
                  className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:grid-cols-6"
                >
                  <select
                    required
                    value={clsDeptId}
                    onChange={(e) => setClsDeptId(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  >
                    <option value="">Dept</option>
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                  <select
                    required
                    value={clsYearId}
                    onChange={(e) => setClsYearId(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  >
                    <option value="">Academic Year</option>
                    {years.map((y) => (
                      <option key={y.id} value={String(y.id)}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    required
                    value={clsYearOfStudy}
                    onChange={(e) => setClsYearOfStudy(e.target.value)}
                    placeholder="Year (1-4)"
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={clsSection}
                    onChange={(e) => setClsSection(e.target.value)}
                    placeholder="Sec (A)"
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={clsName}
                    onChange={(e) => setClsName(e.target.value)}
                    placeholder="e.g. III B.Tech CSE-A"
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-md bg-[#0F2942] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
                  >
                    Add Class
                  </button>
                </form>

                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                  <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                    <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Class Name</th>
                        <th className="px-4 py-3 font-semibold">Department</th>
                        <th className="px-4 py-3 font-semibold">Academic Year</th>
                        <th className="px-4 py-3 font-semibold">Year / Section</th>
                        <th className="px-4 py-3 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {classGroups.map((cg) => (
                        <tr key={cg.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3 font-semibold text-[#0F2942]">{cg.name}</td>
                          <td className="px-4 py-3 font-mono text-xs">{cg.department_code}</td>
                          <td className="px-4 py-3 text-xs text-[#64748B]">
                            {cg.academic_year_name}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            Year {cg.year_of_study} · Section {cg.section}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  label: `Class ${cg.name}`,
                                  endpoint: `/api/academics/class-groups/${cg.id}/`,
                                })
                              }
                              className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 5: Teacher-Subject Assignments */}
            {activeTab === "assignments" && (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      await apiPost("/api/academics/teacher-assignments/", {
                        teacher: Number(assignTeacherId),
                        subject: Number(assignSubjectId),
                        class_group: Number(assignClassId),
                        is_active: true,
                      });
                    }, "Assigned teacher to subject and class.");
                  }}
                  className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:grid-cols-4"
                >
                  <select
                    required
                    value={assignTeacherId}
                    onChange={(e) => setAssignTeacherId(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  >
                    <option value="">-- Select Teacher --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.employee_id} — {t.full_name} ({t.department_code})
                      </option>
                    ))}
                  </select>
                  <select
                    required
                    value={assignSubjectId}
                    onChange={(e) => setAssignSubjectId(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  >
                    <option value="">-- Select Subject --</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    required
                    value={assignClassId}
                    onChange={(e) => setAssignClassId(e.target.value)}
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-2 text-sm"
                  >
                    <option value="">-- Select Class Group --</option>
                    {classGroups.map((cg) => (
                      <option key={cg.id} value={String(cg.id)}>
                        {cg.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
                  >
                    Assign Teacher
                  </button>
                </form>

                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                  <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                    <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Teacher</th>
                        <th className="px-4 py-3 font-semibold">Subject</th>
                        <th className="px-4 py-3 font-semibold">Class Group</th>
                        <th className="px-4 py-3 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {assignments.map((a) => (
                        <tr key={a.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <span className="font-mono text-xs font-semibold text-[#0F2942]">
                              {a.teacher_employee_id}
                            </span>{" "}
                            <span className="text-sm text-[#0F172A]">{a.teacher_name}</span>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-mono font-semibold">{a.subject_code}</span> —{" "}
                            {a.subject_name}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#0F2942]">
                            {a.class_group_name}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  label: `Assignment (${a.teacher_employee_id} -> ${a.subject_code})`,
                                  endpoint: `/api/academics/teacher-assignments/${a.id}/`,
                                })
                              }
                              className="rounded border border-[#E2E8F0] p-1 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Assign HOD Modal */}
      {hodModalDept && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <h4 className="text-base font-bold text-[#0F2942]">
              Assign HOD — {hodModalDept.code} ({hodModalDept.name})
            </h4>
            <form onSubmit={handleAssignHod} className="mt-4 space-y-4">
              <select
                value={selectedHodId}
                onChange={(e) => setSelectedHodId(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
              >
                <option value="">-- Unassign HOD --</option>
                {hodUsers.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    {h.login_id} — {h.full_name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setHodModalDept(null)}
                  className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
                >
                  Save HOD
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <h4 className="text-base font-bold text-[#0F2942]">Confirm Deletion</h4>
            <p className="mt-2 text-sm text-[#64748B]">
              Are you sure you want to permanently delete{" "}
              <strong className="text-[#0F2942]">{deleteTarget.label}</strong>? This action cannot
              be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={submitting}
                className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
