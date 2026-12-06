"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Loader2,
  Search,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPatch, apiPost, getStoredUser } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ClassGroupOption {
  id: number;
  name: string;
  department: number;
  department_code: string;
  year_of_study: number;
  section: string;
}

interface StudentItem {
  id: number;
  user_id: number;
  login_id: string;
  reg_no: string;
  full_name: string;
  email: string;
  is_active: boolean;
  department: number;
  department_code: string;
  department_name: string;
  class_group: number | null;
  class_group_name: string | null;
  college_email: string;
  mobile: string;
  status: string;
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export default function HodStudentsPage() {
  const currentUser = getStoredUser();
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  // Edit / Class Assignment Modal
  const [editingStudent, setEditingStudent] = useState<StudentItem | null>(null);
  const [formFullName, setFormFullName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formMobile, setFormMobile] = useState("");
  const [formClassGroupId, setFormClassGroupId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Deactivate / Reactivate confirmation
  const [statusTarget, setStatusTarget] = useState<StudentItem | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [studentsRes, classesRes] = await Promise.all([
        apiGet<StudentItem[] | { results?: StudentItem[] }>("/api/academics/students/"),
        apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
          "/api/academics/class-groups/"
        ),
      ]);
      setStudents(unwrapList(studentsRes));
      setClassGroups(unwrapList(classesRes));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load department students.");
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

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter && String(s.class_group ?? "") !== classFilter) return false;
      if (statusFilter === "ACTIVE" && !s.is_active) return false;
      if (statusFilter === "INACTIVE" && s.is_active) return false;
      if (!q) return true;
      return (
        s.reg_no.toLowerCase().includes(q) ||
        s.full_name.toLowerCase().includes(q) ||
        s.college_email.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.class_group_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, classFilter, statusFilter]);

  const openEditModal = (student: StudentItem) => {
    setEditingStudent(student);
    setFormFullName(student.full_name);
    setFormEmail(student.college_email || student.email || "");
    setFormMobile(student.mobile || "");
    setFormClassGroupId(student.class_group ? String(student.class_group) : "");
    setError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSubmitting(true);
    setError(null);
    setBannerMsg(null);
    try {
      await apiPatch(`/api/academics/students/${editingStudent.id}/`, {
        full_name: formFullName.trim(),
        college_email: formEmail.trim(),
        mobile: formMobile.trim(),
        class_group: formClassGroupId ? Number(formClassGroupId) : null,
      });
      setBannerMsg(`Updated student ${editingStudent.reg_no}.`);
      setEditingStudent(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update student.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!statusTarget) return;
    setStatusSubmitting(true);
    setError(null);
    setBannerMsg(null);
    try {
      const action = statusTarget.is_active ? "deactivate" : "reactivate";
      await apiPost(`/api/academics/students/${statusTarget.id}/${action}/`);
      setBannerMsg(
        `Student ${statusTarget.reg_no} has been ${
          statusTarget.is_active ? "deactivated" : "reactivated"
        }.`
      );
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update student status.");
    } finally {
      setStatusSubmitting(false);
    }
  };

  const activeCount = students.filter((s) => s.is_active).length;
  const unassignedCount = students.filter((s) => !s.class_group).length;

  return (
    <PortalShell
      requiredRole="HOD"
      title="Department Students"
      subtitle={`Manage students, class assignments, and account status${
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
              Total Department Students
            </p>
            <p className="mt-1 text-2xl font-bold text-[#0F2942]">{students.length}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Active Accounts
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{activeCount}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Unassigned to Class
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{unassignedCount}</p>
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
              placeholder="Search by Reg No, name, email, or class..."
              className="w-full rounded-md border border-[#E2E8F0] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class group"
            className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="">All Classes</option>
            {deptClassGroups.map((cg) => (
              <option key={cg.id} value={String(cg.id)}>
                {cg.name}
              </option>
            ))}
          </select>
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

        {/* Students Table */}
        <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading department students...
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              No students match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Reg No</th>
                    <th className="px-4 py-3">Full Name</th>
                    <th className="px-4 py-3">Class / Section</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                        {s.reg_no}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">{s.full_name}</td>
                      <td className="px-4 py-3 text-[#475569]">
                        {s.class_group_name ? (
                          <span className="inline-flex rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#0F2942]">
                            {s.class_group_name}
                          </span>
                        ) : (
                          <span className="text-xs italic text-amber-700">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">
                        <div>{s.college_email || s.email || "—"}</div>
                        {s.mobile && <div className="font-mono">{s.mobile}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            s.is_active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {s.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit / Assign
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatusTarget(s)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium",
                              s.is_active
                                ? "border-red-200 text-red-700 hover:bg-red-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            )}
                          >
                            {s.is_active ? (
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit & Class Assignment Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold text-[#0F2942]">
                Edit Student — {editingStudent.reg_no}
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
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
                  Class Group Assignment
                </label>
                <select
                  value={formClassGroupId}
                  onChange={(e) => setFormClassGroupId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">— Unassigned —</option>
                  {deptClassGroups.map((cg) => (
                    <option key={cg.id} value={String(cg.id)}>
                      {cg.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#64748B]">
                  College Email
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
                  Mobile
                </label>
                <input
                  type="text"
                  value={formMobile}
                  onChange={(e) => setFormMobile(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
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

      {/* Confirm Deactivate / Reactivate Modal */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-[#0F2942]">
              {statusTarget.is_active ? "Deactivate Student" : "Reactivate Student"}
            </h3>
            <p className="mt-2 text-sm text-[#475569]">
              Are you sure you want to {statusTarget.is_active ? "deactivate" : "reactivate"}{" "}
              <strong>{statusTarget.full_name}</strong> ({statusTarget.reg_no})?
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
