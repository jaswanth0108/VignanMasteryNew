"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  Filter,
  Megaphone,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  ApiError,
  apiDelete,
  apiGet,
  apiPost,
  getStoredUser,
  type UserRole,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export type AnnouncementCategory =
  | "college"
  | "department"
  | "class"
  | "exam"
  | "contest"
  | "calendar";

export type AnnouncementScope =
  | "all"
  | "students"
  | "teachers"
  | "department"
  | "class_group";

export type AnnouncementStatus = "draft" | "scheduled" | "published" | "archived";

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  category: AnnouncementCategory;
  target_scope: AnnouncementScope;
  target_department?: number | null;
  target_department_code?: string | null;
  target_department_name?: string | null;
  target_class_group?: number | null;
  target_class_group_name?: string | null;
  attachment?: string | null;
  scheduled_at?: string | null;
  expires_at?: string | null;
  status: AnnouncementStatus;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at: string;
}

interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

interface ClassGroupOption {
  id: number;
  name: string;
  department: number;
  department_code?: string;
}

const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  college: "College",
  department: "Department",
  class: "Class",
  exam: "Exam",
  contest: "Contest",
  calendar: "Calendar",
};

const SCOPE_LABELS: Record<AnnouncementScope, string> = {
  all: "All Users (College-wide)",
  students: "All Students",
  teachers: "All Teachers",
  department: "Department",
  class_group: "Class Group",
};

const STATUS_BADGE_STYLES: Record<AnnouncementStatus, string> = {
  published: "bg-emerald-50 text-emerald-700 border-emerald-200",
  scheduled: "bg-amber-50 text-amber-700 border-amber-200",
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  archived: "bg-slate-50 text-slate-500 border-slate-200",
};

function unwrapList<T>(res: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.results)) return res.results;
  return [];
}

function getAllowedScopesForRole(role: UserRole): AnnouncementScope[] {
  switch (role) {
    case "TEACHER":
      return ["class_group"];
    case "HOD":
      return ["department", "class_group"];
    case "PRINCIPAL":
    case "ADMIN":
      return ["all", "students", "teachers", "department", "class_group"];
    default:
      return [];
  }
}

function getDefaultCategoryForRole(role: UserRole): AnnouncementCategory {
  switch (role) {
    case "TEACHER":
      return "class";
    case "HOD":
      return "department";
    default:
      return "college";
  }
}

function getDefaultScopeForRole(role: UserRole): AnnouncementScope {
  switch (role) {
    case "TEACHER":
      return "class_group";
    case "HOD":
      return "department";
    default:
      return "all";
  }
}

export function AnnouncementsBoard({ role }: { role: UserRole }) {
  const canCreate = role !== "STUDENT";
  const currentUser = getStoredUser();

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [scopeFilter, setScopeFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>(() =>
    getDefaultCategoryForRole(role)
  );
  const [targetScope, setTargetScope] = useState<AnnouncementScope>(() =>
    getDefaultScopeForRole(role)
  );
  const [targetDepartment, setTargetDepartment] = useState<string>("");
  const [targetClassGroup, setTargetClassGroup] = useState<string>("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<number | null>(null);

  const allowedScopes = useMemo(() => getAllowedScopesForRole(role), [role]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== "ALL") params.set("category", categoryFilter);
      if (scopeFilter !== "ALL") params.set("target_scope", scopeFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const query = params.toString();
      const url = query
        ? `/api/notifications/announcements/?${query}`
        : "/api/notifications/announcements/";

      const res = await apiGet<AnnouncementItem[] | { results?: AnnouncementItem[] }>(url);
      setAnnouncements(unwrapList(res));
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Failed to load announcements.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, scopeFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!canCreate) return;
    let active = true;

    async function loadReferenceOptions() {
      try {
        const [deptRes, cgRes] = await Promise.allSettled([
          apiGet<DepartmentOption[] | { results?: DepartmentOption[] }>(
            "/api/institution/departments/"
          ),
          apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
            "/api/academics/class-groups/"
          ),
        ]);

        if (!active) return;
        if (deptRes.status === "fulfilled") {
          const depts = unwrapList(deptRes.value);
          setDepartments(depts);
          if (currentUser?.department_code) {
            const match = depts.find((d) => d.code === currentUser.department_code);
            if (match) setTargetDepartment(String(match.id));
          }
        }
        if (cgRes.status === "fulfilled") {
          setClassGroups(unwrapList(cgRes.value));
        }
      } catch {
        // Reference options are optional helpers
      }
    }

    void loadReferenceOptions();
    return () => {
      active = false;
    };
  }, [canCreate, currentUser?.department_code]);

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return announcements.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
      if (scopeFilter !== "ALL" && item.target_scope !== scopeFilter) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        (item.created_by_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [announcements, categoryFilter, scopeFilter, statusFilter, searchQuery]);

  async function handleCreate(desiredStatus: "published" | "scheduled" | "draft") {
    setError(null);
    setBannerMessage(null);

    if (!title.trim() || !body.trim()) {
      setError("Title and announcement message are required.");
      return;
    }

    if (targetScope === "class_group" && !targetClassGroup) {
      setError("Please select a target class group for class-level announcements.");
      return;
    }

    if (targetScope === "department" && !targetDepartment && role !== "HOD") {
      setError("Please select a target department.");
      return;
    }

    if (desiredStatus === "scheduled" && !scheduledAt) {
      setError("Please select a scheduled date/time.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        body: body.trim(),
        category,
        target_scope: targetScope,
        status: desiredStatus,
      };
      if (targetScope === "department" && targetDepartment) {
        payload.target_department = Number(targetDepartment);
      }
      if (targetScope === "class_group" && targetClassGroup) {
        payload.target_class_group = Number(targetClassGroup);
      }
      if (scheduledAt) {
        payload.scheduled_at = new Date(scheduledAt).toISOString();
      }
      if (expiresAt) {
        payload.expires_at = new Date(expiresAt).toISOString();
      }

      await apiPost<AnnouncementItem>("/api/notifications/announcements/", payload);
      setTitle("");
      setBody("");
      setScheduledAt("");
      setExpiresAt("");
      setShowCreateForm(false);
      setBannerMessage(
        desiredStatus === "published"
          ? "Announcement published successfully."
          : desiredStatus === "scheduled"
            ? "Announcement scheduled successfully."
            : "Announcement saved as draft."
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create announcement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublish(id: number) {
    setActionId(id);
    setError(null);
    setBannerMessage(null);
    try {
      await apiPost(`/api/notifications/announcements/${id}/publish/`);
      setBannerMessage("Announcement published.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to publish announcement.");
    } finally {
      setActionId(null);
    }
  }

  async function handleArchive(id: number) {
    setActionId(id);
    setError(null);
    setBannerMessage(null);
    try {
      await apiPost(`/api/notifications/announcements/${id}/archive/`);
      setBannerMessage("Announcement archived.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to archive announcement.");
    } finally {
      setActionId(null);
    }
  }

  async function handleDelete(id: number) {
    setActionId(id);
    setError(null);
    setBannerMessage(null);
    try {
      await apiDelete(`/api/notifications/announcements/${id}/`);
      setBannerMessage("Announcement deleted.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete announcement.");
    } finally {
      setActionId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0]">
            <Megaphone className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#0F2942]">
              Announcements Board
            </h2>
            <p className="text-xs text-[#64748B]">
              {role === "TEACHER"
                ? "Post class-level announcements and review campus notices."
                : role === "HOD"
                  ? "Manage department and class-level announcements."
                  : role === "STUDENT"
                    ? "Stay updated with college, department, class, and exam notices."
                    : "Manage college-wide, department, and class announcements."}
            </p>
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
          >
            {showCreateForm ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Close Composer</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Announcement</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Feedback banners */}
      {bannerMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bannerMessage}</span>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Composer */}
      {canCreate && showCreateForm && (
        <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F2942]">
            Create Announcement
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label
                htmlFor="ann-title"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Title
              </label>
              <input
                id="ann-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Mid-Term Lab Schedule Update"
                className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="ann-category"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Category
              </label>
              <select
                id="ann-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              >
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ann-scope"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Target Scope
              </label>
              <select
                id="ann-scope"
                value={targetScope}
                onChange={(e) => setTargetScope(e.target.value as AnnouncementScope)}
                className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              >
                {allowedScopes.map((sc) => (
                  <option key={sc} value={sc}>
                    {SCOPE_LABELS[sc]}
                  </option>
                ))}
              </select>
            </div>

            {(targetScope === "department" || targetScope === "class_group") &&
              departments.length > 0 && (
                <div>
                  <label
                    htmlFor="ann-dept"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Target Department
                  </label>
                  <select
                    id="ann-dept"
                    value={targetDepartment}
                    onChange={(e) => setTargetDepartment(e.target.value)}
                    disabled={role === "HOD" && Boolean(currentUser?.department_code)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] disabled:bg-[#F8FAFC] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="">Select department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {targetScope === "class_group" && (
              <div>
                <label
                  htmlFor="ann-class-group"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Target Class Group
                </label>
                <select
                  id="ann-class-group"
                  value={targetClassGroup}
                  onChange={(e) => setTargetClassGroup(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">Select class group...</option>
                  {classGroups
                    .filter(
                      (cg) =>
                        !targetDepartment || String(cg.department) === targetDepartment
                    )
                    .map((cg) => (
                      <option key={cg.id} value={cg.id}>
                        {cg.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="ann-scheduled"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Schedule For (Optional)
              </label>
              <input
                id="ann-scheduled"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="ann-expires"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Expires At (Optional)
              </label>
              <input
                id="ann-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="ann-body"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Message Body
              </label>
              <textarea
                id="ann-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write clear instructions or notice details..."
                className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreate("draft")}
              className="rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              Save Draft
            </button>
            {scheduledAt && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate("scheduled")}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                <span>Schedule</span>
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreate("published")}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? "Saving..." : "Publish Now"}</span>
            </button>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            <Filter className="h-4 w-4" aria-hidden="true" />
            <span>Filters</span>
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, body, or author..."
            className="flex-1 rounded-md border border-[#E2E8F0] px-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          />

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
          >
            <option value="ALL">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by target scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
          >
            <option value="ALL">All Scopes</option>
            {Object.entries(SCOPE_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>

          {canCreate && (
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
            >
              <option value="ALL">All Statuses</option>
              <option value="published">Published</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          )}
        </div>
      </section>

      {/* Announcements List */}
      {loading ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
          Loading announcements...
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
          No announcements match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAnnouncements.map((item) => {
            const isBusy = actionId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#0F2942] ring-1 ring-[#E2E8F0]">
                        {CATEGORY_LABELS[item.category] ?? item.category}
                      </span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#1E3A8A]">
                        {SCOPE_LABELS[item.target_scope] ?? item.target_scope}
                        {item.target_department_name
                          ? ` • ${item.target_department_name}`
                          : ""}
                        {item.target_class_group_name
                          ? ` • ${item.target_class_group_name}`
                          : ""}
                      </span>
                      {canCreate && (role !== "TEACHER" || item.category === "class") && (
                        <span
                          className={cn(
                            "rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase",
                            STATUS_BADGE_STYLES[item.status]
                          )}
                        >
                          {item.status}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-[#0F172A]">{item.title}</h3>
                  </div>

                  {canCreate && (role !== "TEACHER" || item.category === "class") && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {(item.status === "draft" || item.status === "scheduled") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePublish(item.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#0F2942] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Publish</span>
                        </button>
                      )}
                      {item.status !== "archived" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleArchive(item.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Archive</span>
                        </button>
                      )}
                      {item.status === "draft" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(item.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#0F172A]">
                  {item.body}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]">
                  <span>
                    Posted by:{" "}
                    <strong className="text-[#0F172A]">
                      {item.created_by_name ?? "Institution"}
                    </strong>
                  </span>
                  <span>
                    Created: {new Date(item.created_at).toLocaleString()}
                  </span>
                  {item.scheduled_at && (
                    <span>
                      Scheduled: {new Date(item.scheduled_at).toLocaleString()}
                    </span>
                  )}
                  {item.expires_at && (
                    <span>
                      Expires: {new Date(item.expires_at).toLocaleString()}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
