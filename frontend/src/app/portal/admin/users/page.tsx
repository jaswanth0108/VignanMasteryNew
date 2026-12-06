"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  KeyRound,
  Loader2,
  Plus,
  Search,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

type RoleTab = "STUDENT" | "TEACHER" | "HOD" | "PRINCIPAL";

interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

interface ClassGroupOption {
  id: number;
  name: string;
  department: number;
  department_code: string;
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

interface LeadershipItem {
  id: number;
  login_id: string;
  full_name: string;
  email: string;
  role: "HOD" | "PRINCIPAL";
  is_active: boolean;
  headed_department: { id: number; code: string; name: string } | null;
}

interface UnifiedUserRow {
  profileId: number;
  userId: number;
  loginId: string;
  fullName: string;
  email: string;
  role: RoleTab;
  isActive: boolean;
  departmentId: number | null;
  departmentLabel: string;
  secondaryLabel: string;
  classGroupId?: number | null;
  mobile?: string;
  status?: string;
  designation?: string;
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export default function AdminUsersPage() {
  const [activeRole, setActiveRole] = useState<RoleTab>("STUDENT");
  const [searchQuery, setSearchQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [rows, setRows] = useState<UnifiedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<UnifiedUserRow | null>(null);
  const [formLoginId, setFormLoginId] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formDepartmentId, setFormDepartmentId] = useState<string>("");
  const [formClassGroupId, setFormClassGroupId] = useState<string>("");
  const [formMobile, setFormMobile] = useState("");
  const [formDesignation, setFormDesignation] = useState("Assistant Professor");
  const [formPassword, setFormPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Confirm Deactivate/Activate Dialog
  const [statusTarget, setStatusTarget] = useState<UnifiedUserRow | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Reset Password Dialog
  const [resetTarget, setResetTarget] = useState<UnifiedUserRow | null>(null);
  const [resetResult, setResetResult] = useState<{ loginId: string; tempPassword: string } | null>(
    null
  );
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const loadReferenceData = useCallback(async () => {
    try {
      const [deptsRes, classesRes] = await Promise.all([
        apiGet<DepartmentOption[] | { results?: DepartmentOption[] }>("/api/institution/departments/"),
        apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>("/api/academics/class-groups/"),
      ]);
      setDepartments(unwrapList(deptsRes));
      setClassGroups(unwrapList(classesRes));
    } catch {
      // Non-fatal if reference lists fail; main list will report errors
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      if (activeRole === "STUDENT") {
        const res = await apiGet<StudentItem[] | { results?: StudentItem[] }>(
          "/api/academics/students/"
        );
        const list = unwrapList(res);
        setRows(
          list.map((s) => ({
            profileId: s.id,
            userId: s.user_id,
            loginId: s.reg_no || s.login_id,
            fullName: s.full_name,
            email: s.college_email || s.email,
            role: "STUDENT",
            isActive: s.is_active,
            departmentId: s.department,
            departmentLabel: s.department_code || s.department_name,
            secondaryLabel: s.class_group_name || "Unassigned",
            classGroupId: s.class_group,
            mobile: s.mobile,
            status: s.status,
          }))
        );
      } else if (activeRole === "TEACHER") {
        const res = await apiGet<TeacherItem[] | { results?: TeacherItem[] }>(
          "/api/academics/teachers/"
        );
        const list = unwrapList(res);
        setRows(
          list.map((t) => ({
            profileId: t.id,
            userId: t.user_id,
            loginId: t.employee_id || t.login_id,
            fullName: t.full_name,
            email: t.email,
            role: "TEACHER",
            isActive: t.is_active,
            departmentId: t.department,
            departmentLabel: t.department_code || t.department_name,
            secondaryLabel: t.designation || "Faculty",
            designation: t.designation,
          }))
        );
      } else {
        const res = await apiGet<LeadershipItem[] | { results?: LeadershipItem[] }>(
          `/api/academics/leadership/?role=${activeRole}`
        );
        const list = unwrapList(res).filter((u) => u.role === activeRole);
        setRows(
          list.map((u) => ({
            profileId: u.id,
            userId: u.id,
            loginId: u.login_id,
            fullName: u.full_name,
            email: u.email,
            role: u.role,
            isActive: u.is_active,
            departmentId: u.headed_department?.id ?? null,
            departmentLabel: u.headed_department?.code ?? "Institution-wide",
            secondaryLabel: u.role === "HOD" ? "Head of Department" : "Principal",
          }))
        );
      }
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [activeRole]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "ACTIVE" && !r.isActive) return false;
      if (statusFilter === "INACTIVE" && r.isActive) return false;
      if (departmentFilter && String(r.departmentId ?? "") !== departmentFilter) return false;
      if (!q) return true;
      return (
        r.loginId.toLowerCase().includes(q) ||
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.departmentLabel.toLowerCase().includes(q)
      );
    });
  }, [rows, searchQuery, departmentFilter, statusFilter]);

  function openCreateModal() {
    setEditingRow(null);
    setFormLoginId("");
    setFormFullName("");
    setFormEmail("");
    setFormDepartmentId(departments[0] ? String(departments[0].id) : "");
    setFormClassGroupId("");
    setFormMobile("");
    setFormDesignation("Assistant Professor");
    setFormPassword("");
    setModalOpen(true);
  }

  function openEditModal(row: UnifiedUserRow) {
    setEditingRow(row);
    setFormLoginId(row.loginId);
    setFormFullName(row.fullName);
    setFormEmail(row.email);
    setFormDepartmentId(row.departmentId ? String(row.departmentId) : "");
    setFormClassGroupId(row.classGroupId ? String(row.classGroupId) : "");
    setFormMobile(row.mobile ?? "");
    setFormDesignation(row.designation ?? "Assistant Professor");
    setFormPassword("");
    setModalOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setBannerMsg(null);

    try {
      if (activeRole === "STUDENT") {
        if (editingRow) {
          await apiPatch(`/api/academics/students/${editingRow.profileId}/`, {
            full_name: formFullName.trim(),
            college_email: formEmail.trim(),
            department: Number(formDepartmentId),
            class_group: formClassGroupId ? Number(formClassGroupId) : null,
            mobile: formMobile.trim(),
          });
          setBannerMsg(`Updated student ${editingRow.loginId}.`);
        } else {
          await apiPost("/api/academics/students/", {
            reg_no: formLoginId.trim(),
            full_name: formFullName.trim(),
            college_email: formEmail.trim(),
            department: Number(formDepartmentId),
            class_group: formClassGroupId ? Number(formClassGroupId) : null,
            mobile: formMobile.trim(),
            password: formPassword.trim() || undefined,
          });
          setBannerMsg(`Created student ${formLoginId.trim()}.`);
        }
      } else if (activeRole === "TEACHER") {
        if (editingRow) {
          await apiPatch(`/api/academics/teachers/${editingRow.profileId}/`, {
            full_name: formFullName.trim(),
            email: formEmail.trim(),
            department: Number(formDepartmentId),
            designation: formDesignation.trim(),
          });
          setBannerMsg(`Updated teacher ${editingRow.loginId}.`);
        } else {
          await apiPost("/api/academics/teachers/", {
            employee_id: formLoginId.trim(),
            full_name: formFullName.trim(),
            email: formEmail.trim(),
            department: Number(formDepartmentId),
            designation: formDesignation.trim(),
            password: formPassword.trim() || undefined,
          });
          setBannerMsg(`Created teacher ${formLoginId.trim()}.`);
        }
      } else {
        if (editingRow) {
          await apiPatch(`/api/academics/leadership/${editingRow.userId}/`, {
            full_name: formFullName.trim(),
            email: formEmail.trim(),
            role: activeRole,
            department_id: activeRole === "HOD" && formDepartmentId ? Number(formDepartmentId) : null,
          });
          setBannerMsg(`Updated ${activeRole} ${editingRow.loginId}.`);
        } else {
          await apiPost("/api/academics/leadership/", {
            login_id: formLoginId.trim(),
            full_name: formFullName.trim(),
            email: formEmail.trim(),
            role: activeRole,
            department_id: activeRole === "HOD" && formDepartmentId ? Number(formDepartmentId) : null,
            password: formPassword.trim() || undefined,
          });
          setBannerMsg(`Created ${activeRole} ${formLoginId.trim()}.`);
        }
      }

      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Failed to save user.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmToggleStatus() {
    if (!statusTarget) return;
    setStatusSubmitting(true);
    setError(null);
    setBannerMsg(null);

    try {
      const action = statusTarget.isActive ? "deactivate" : "activate";
      await apiPost(`/api/accounts/users/${statusTarget.userId}/${action}/`);
      setBannerMsg(
        `${statusTarget.loginId} has been ${statusTarget.isActive ? "deactivated" : "activated"}.`
      );
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error ? err.message : "Failed to update account status."
      );
      setStatusTarget(null);
    } finally {
      setStatusSubmitting(false);
    }
  }

  async function handleResetPassword() {
    if (!resetTarget) return;
    setResetSubmitting(true);
    setError(null);

    try {
      const res = await apiPost<{ login_id: string; temporary_password: string }>(
        `/api/accounts/users/${resetTarget.userId}/admin-reset-password/`,
        {}
      );
      setResetResult({
        loginId: res.login_id || resetTarget.loginId,
        tempPassword: res.temporary_password,
      });
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error ? err.message : "Failed to reset password."
      );
      setResetTarget(null);
    } finally {
      setResetSubmitting(false);
    }
  }

  const roleTabs: { id: RoleTab; label: string }[] = [
    { id: "STUDENT", label: "Students" },
    { id: "TEACHER", label: "Teachers" },
    { id: "HOD", label: "HODs" },
    { id: "PRINCIPAL", label: "Principals" },
  ];

  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Users & Roles Management"
      subtitle="Manage Students, Teachers, HODs, and Principals"
    >
      <div className="space-y-5">
        {/* Role Tabs + Create Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-1">
            {roleTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveRole(tab.id);
                  setDepartmentFilter("");
                }}
                className={cn(
                  "rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors",
                  activeRole === tab.id
                    ? "bg-[#0F2942] text-white"
                    : "text-[#0F172A] hover:bg-[#F8FAFC]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
          >
            <Plus className="h-4 w-4" />
            Add {activeRole === "HOD" ? "HOD" : activeRole.charAt(0) + activeRole.slice(1).toLowerCase()}
          </button>
        </div>

        {/* Feedback Banners */}
        {bannerMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{bannerMsg}</span>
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

        {/* Filters */}
        <div className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, name, email, or department..."
              className="w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
            className="rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
            aria-label="Filter by account status"
            className="rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        {/* Users Table */}
        <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading {activeRole.toLowerCase()} accounts...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              No {activeRole.toLowerCase()} records match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Login ID</th>
                    <th className="px-4 py-3 font-semibold">Full Name</th>
                    <th className="px-4 py-3 font-semibold">Department</th>
                    <th className="px-4 py-3 font-semibold">
                      {activeRole === "STUDENT" ? "Class Group" : "Designation / Role"}
                    </th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredRows.map((row) => (
                    <tr key={`${row.role}-${row.userId}`} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                        {row.loginId}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0F172A]">{row.fullName}</p>
                        <p className="text-xs text-[#64748B]">{row.email || "No email"}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#0F172A]">
                        {row.departmentLabel}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">{row.secondaryLabel}</td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            row.isActive
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : "bg-red-50 text-red-700 ring-1 ring-red-200"
                          )}
                        >
                          {row.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title="Edit user"
                            className="rounded border border-[#E2E8F0] p-1.5 text-[#0F2942] hover:bg-[#F8FAFC]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetResult(null);
                              setResetTarget(row);
                            }}
                            title="Reset password"
                            className="rounded border border-[#E2E8F0] p-1.5 text-[#1E3A8A] hover:bg-[#F8FAFC]"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatusTarget(row)}
                            title={row.isActive ? "Deactivate user" : "Activate user"}
                            className={cn(
                              "rounded border border-[#E2E8F0] p-1.5 hover:bg-[#F8FAFC]",
                              row.isActive ? "text-red-700" : "text-emerald-700"
                            )}
                          >
                            {row.isActive ? (
                              <UserX className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold text-[#0F2942]">
                {editingRow ? `Edit ${activeRole}` : `Create ${activeRole}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2942]">
                  {activeRole === "STUDENT" ? "Registration No" : "Employee / Login ID"}
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingRow)}
                  value={formLoginId}
                  onChange={(e) => setFormLoginId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F2942]">Full Name</label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F2942]">
                  {activeRole === "STUDENT" ? "College Email" : "Email"}
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              {activeRole !== "PRINCIPAL" && (
                <div>
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    Department {activeRole === "HOD" ? "(Optional)" : ""}
                  </label>
                  <select
                    required={activeRole === "STUDENT" || activeRole === "TEACHER"}
                    value={formDepartmentId}
                    onChange={(e) => setFormDepartmentId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  >
                    <option value="">-- Select Department --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeRole === "STUDENT" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2942]">
                      Class Group
                    </label>
                    <select
                      value={formClassGroupId}
                      onChange={(e) => setFormClassGroupId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {classGroups
                        .filter(
                          (c) => !formDepartmentId || String(c.department) === formDepartmentId
                        )
                        .map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2942]">Mobile</label>
                    <input
                      type="text"
                      value={formMobile}
                      onChange={(e) => setFormMobile(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {activeRole === "TEACHER" && (
                <div>
                  <label className="block text-xs font-semibold text-[#0F2942]">Designation</label>
                  <input
                    type="text"
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
              )}

              {!editingRow && (
                <div>
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    Initial Password (Optional)
                  </label>
                  <input
                    type="text"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Defaults to <LoginID>@123 if left blank"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingRow ? "Save Changes" : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activate / Deactivate Confirmation Dialog */}
      {statusTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <h4 className="text-base font-bold text-[#0F2942]">
              {statusTarget.isActive ? "Deactivate Account" : "Activate Account"}
            </h4>
            <p className="mt-2 text-sm text-[#64748B]">
              Are you sure you want to {statusTarget.isActive ? "deactivate" : "activate"}{" "}
              <strong className="text-[#0F2942]">
                {statusTarget.fullName} ({statusTarget.loginId})
              </strong>
              ?
              {statusTarget.isActive &&
                " Active sessions will be revoked immediately and the user will be blocked from signing in."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleStatus}
                disabled={statusSubmitting}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50",
                  statusTarget.isActive
                    ? "bg-red-700 hover:bg-red-800"
                    : "bg-emerald-700 hover:bg-emerald-800"
                )}
              >
                {statusSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {statusTarget.isActive ? "Deactivate" : "Activate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Dialog */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <h4 className="text-base font-bold text-[#0F2942]">Admin Password Reset</h4>
            {resetResult ? (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-[#64748B]">
                  A temporary password has been generated for{" "}
                  <strong className="text-[#0F2942]">{resetResult.loginId}</strong>. The user will
                  be required to change it on next sign-in.
                </p>
                <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-3 font-mono text-sm font-bold text-[#0F2942]">
                  {resetResult.tempPassword}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(null);
                      setResetResult(null);
                    }}
                    className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2 text-sm text-[#64748B]">
                  Generate a new temporary password for{" "}
                  <strong className="text-[#0F2942]">
                    {resetTarget.fullName} ({resetTarget.loginId})
                  </strong>
                  ? Existing active sessions will be revoked.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    disabled={resetSubmitting}
                    className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                  >
                    {resetSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Reset Password
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
