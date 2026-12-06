"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit2,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, getStoredUser } from "@/lib/api";
import { cn } from "@/lib/utils";

interface TeacherItem {
  id: number;
  user_id: number;
  login_id: string;
  employee_id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  department: number;
  department_code: string;
  department_name: string;
  designation: string;
}

interface ClassGroupOption {
  id: number;
  name: string;
  department: number;
  department_code: string;
}

interface SubjectOption {
  id: number;
  code: string;
  name: string;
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
  department_id: number;
  is_active: boolean;
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export default function HodTeachersPage() {
  const currentUser = getStoredUser();
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  // Edit Teacher Modal
  const [editingTeacher, setEditingTeacher] = useState<TeacherItem | null>(null);
  const [formFullName, setFormFullName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formDesignation, setFormDesignation] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Class & Subject Assignment Modal
  const [assignTeacher, setAssignTeacher] = useState<TeacherItem | null>(null);
  const [assignClassId, setAssignClassId] = useState<string>("");
  const [assignSubjectId, setAssignSubjectId] = useState<string>("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Deactivate / Reactivate confirmation
  const [statusTarget, setStatusTarget] = useState<TeacherItem | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [teachersRes, assignRes, classesRes, subjectsRes] = await Promise.all([
        apiGet<TeacherItem[] | { results?: TeacherItem[] }>("/api/academics/teachers/"),
        apiGet<TeacherAssignment[] | { results?: TeacherAssignment[] }>(
          "/api/academics/teacher-assignments/"
        ),
        apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
          "/api/academics/class-groups/"
        ),
        apiGet<SubjectOption[] | { results?: SubjectOption[] }>("/api/academics/subjects/"),
      ]);
      setTeachers(unwrapList(teachersRes));
      setAssignments(unwrapList(assignRes));
      setClassGroups(unwrapList(classesRes));
      setSubjects(unwrapList(subjectsRes));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load department teachers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const deptClassGroups = useMemo(() => {
    if (!currentUser?.department_code) return classGroups;
    const matched = classGroups.filter((c) => c.department_code === currentUser.department_code);
    return matched.length > 0 ? matched : classGroups;
  }, [classGroups, currentUser?.department_code]);

  const deptSubjects = useMemo(() => {
    if (!currentUser?.department_code) return subjects;
    const matched = subjects.filter((s) => s.department_code === currentUser.department_code);
    return matched.length > 0 ? matched : subjects;
  }, [subjects, currentUser?.department_code]);

  const assignmentsByTeacher = useMemo(() => {
    const map = new Map<number, TeacherAssignment[]>();
    for (const a of assignments) {
      const list = map.get(a.teacher) ?? [];
      list.push(a);
      map.set(a.teacher, list);
    }
    return map;
  }, [assignments]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (statusFilter === "ACTIVE" && !t.is_active) return false;
      if (statusFilter === "INACTIVE" && t.is_active) return false;
      if (!q) return true;
      return (
        t.employee_id.toLowerCase().includes(q) ||
        t.full_name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q)
      );
    });
  }, [teachers, searchQuery, statusFilter]);

  const openEditModal = (teacher: TeacherItem) => {
    setEditingTeacher(teacher);
    setFormFullName(teacher.full_name);
    setFormEmail(teacher.email || "");
    setFormDesignation(teacher.designation || "");
    setError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) return;
    setSubmitting(true);
    setError(null);
    setBannerMsg(null);
    try {
      await apiPatch(`/api/academics/teachers/${editingTeacher.id}/`, {
        full_name: formFullName.trim(),
        email: formEmail.trim(),
        designation: formDesignation.trim(),
      });
      setBannerMsg(`Updated teacher ${editingTeacher.employee_id}.`);
      setEditingTeacher(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update teacher.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTeacher || !assignClassId || !assignSubjectId) return;
    setAssignSubmitting(true);
    setError(null);
    setBannerMsg(null);
    try {
      await apiPost("/api/academics/teacher-assignments/", {
        teacher: assignTeacher.id,
        class_group: Number(assignClassId),
        subject: Number(assignSubjectId),
        is_active: true,
      });
      setBannerMsg(`Assigned class & subject to ${assignTeacher.full_name}.`);
      setAssignClassId("");
      setAssignSubjectId("");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create class assignment.");
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleRemoveAssignment = async (assignmentId: number) => {
    setError(null);
    try {
      await apiDelete(`/api/academics/teacher-assignments/${assignmentId}/`);
      setBannerMsg("Removed class/subject assignment.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove assignment.");
    }
  };

  const handleToggleStatus = async () => {
    if (!statusTarget) return;
    setStatusSubmitting(true);
    setError(null);
    setBannerMsg(null);
    try {
      const action = statusTarget.is_active ? "deactivate" : "reactivate";
      await apiPost(`/api/academics/teachers/${statusTarget.id}/${action}/`);
      setBannerMsg(
        `Teacher ${statusTarget.employee_id} has been ${
          statusTarget.is_active ? "deactivated" : "reactivated"
        }.`
      );
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update teacher status.");
    } finally {
      setStatusSubmitting(false);
    }
  };

  const activeCount = teachers.filter((t) => t.is_active).length;

  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Teachers"
      subtitle={`Manage faculty profiles, class-subject assignments, and account status${
        currentUser?.department_code ? ` (${currentUser.department_code})` : ""
      }`}
    >
      <div className="space-y-6">
        {bannerMsg && (
          <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{bannerMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Summary KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Total Faculty
            </p>
            <p className="mt-1 text-2xl font-bold text-[#0F2942]">{teachers.length}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Active Faculty
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{activeCount}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Class-Subject Assignments
            </p>
            <p className="mt-1 text-2xl font-bold text-[#1E3A8A]">{assignments.length}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Employee ID, name, email, or designation..."
              className="w-full rounded-md border border-[#E2E8F0] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
            aria-label="Filter by account status"
            className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        {/* Teachers Table */}
        <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading department teachers...
            </div>
          ) : filteredTeachers.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              No teachers match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Employee ID</th>
                    <th className="px-4 py-3">Name & Designation</th>
                    <th className="px-4 py-3">Assigned Classes & Subjects</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredTeachers.map((t) => {
                    const teacherAssignments = assignmentsByTeacher.get(t.id) ?? [];
                    return (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                          {t.employee_id}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#0F172A]">{t.full_name}</div>
                          <div className="text-xs text-[#64748B]">
                            {t.designation || "Faculty"} • {t.email || "No email"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {teacherAssignments.length === 0 ? (
                            <span className="text-xs italic text-[#64748B]">No assignments</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {teacherAssignments.map((a) => (
                                <span
                                  key={a.id}
                                  className="inline-flex items-center gap-1 rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#0F2942]"
                                >
                                  {a.class_group_name} ({a.subject_code})
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                              t.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            )}
                          >
                            {t.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAssignTeacher(t)}
                              className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#1E3A8A] hover:bg-[#F8FAFC]"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              Classes
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC]"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatusTarget(t)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium",
                                t.is_active
                                  ? "border-red-200 text-red-700 hover:bg-red-50"
                                  : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              )}
                            >
                              {t.is_active ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Reactivate
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit Teacher Modal */}
      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold text-[#0F2942]">
                Edit Teacher — {editingTeacher.employee_id}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#64748B]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#64748B]">
                  Email
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#64748B]">
                  Designation
                </label>
                <input
                  type="text"
                  value={formDesignation}
                  onChange={(e) => setFormDesignation(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTeacher(null)}
                  className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#475569] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Class & Subject Assignment Modal */}
      {assignTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold text-[#0F2942]">
                Class Assignments — {assignTeacher.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setAssignTeacher(null)}
                className="text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Current Assignments
                </h4>
                <div className="mt-2 space-y-2">
                  {(assignmentsByTeacher.get(assignTeacher.id) ?? []).length === 0 ? (
                    <p className="text-xs italic text-[#64748B]">No classes assigned yet.</p>
                  ) : (
                    (assignmentsByTeacher.get(assignTeacher.id) ?? []).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                      >
                        <span>
                          <strong className="text-[#0F2942]">{a.class_group_name}</strong> —{" "}
                          {a.subject_code} ({a.subject_name})
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveAssignment(a.id)}
                          className="text-red-600 hover:text-red-800"
                          title="Remove assignment"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form onSubmit={handleAddAssignment} className="space-y-3 border-t border-[#E2E8F0] pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Assign New Class & Subject
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    required
                    value={assignClassId}
                    onChange={(e) => setAssignClassId(e.target.value)}
                    className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="">Select Class Group...</option>
                    {deptClassGroups.map((cg) => (
                      <option key={cg.id} value={String(cg.id)}>
                        {cg.name}
                      </option>
                    ))}
                  </select>
                  <select
                    required
                    value={assignSubjectId}
                    onChange={(e) => setAssignSubjectId(e.target.value)}
                    className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="">Select Subject...</option>
                    {deptSubjects.map((sub) => (
                      <option key={sub.id} value={String(sub.id)}>
                        {sub.code} — {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAssignTeacher(null)}
                    className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#475569] hover:bg-[#F8FAFC]"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={assignSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                  >
                    {assignSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    Add Assignment
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Deactivate / Reactivate Modal */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-[#0F2942]">
              {statusTarget.is_active ? "Deactivate Teacher" : "Reactivate Teacher"}
            </h3>
            <p className="mt-2 text-sm text-[#475569]">
              Are you sure you want to {statusTarget.is_active ? "deactivate" : "reactivate"}{" "}
              <strong>{statusTarget.full_name}</strong> ({statusTarget.employee_id})?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#475569] hover:bg-[#F8FAFC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusSubmitting}
                onClick={() => void handleToggleStatus()}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-60",
                  statusTarget.is_active
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                )}
              >
                {statusSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
