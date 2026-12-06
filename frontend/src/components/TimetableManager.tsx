"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, type UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface PeriodSlot {
  id: number;
  period_number: number;
  start_time: string;
  end_time: string;
  label: string;
}

export interface RoomLab {
  id: number;
  code: string;
  name: string;
  room_type: "classroom" | "lab" | string;
  capacity?: number;
  department?: number | null;
  department_code?: string | null;
}

export interface TimetableVersion {
  id: number;
  department: number;
  department_code?: string | null;
  department_name?: string | null;
  class_group: number;
  class_group_name?: string | null;
  version_number: number;
  status: "draft" | "published" | "archived" | string;
  published_at?: string | null;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at?: string;
}

export interface TimetableEntry {
  id: number;
  version: number;
  day_of_week: number; // 0 = Monday .. 5 = Saturday
  period_slot: number;
  period_slot_label?: string;
  period_number?: number;
  start_time?: string;
  end_time?: string;
  subject: number;
  subject_code?: string;
  subject_name?: string;
  teacher: number;
  teacher_name?: string;
  teacher_employee_id?: string;
  room_lab: number;
  room_code?: string;
  room_name?: string;
  room_lab_code?: string;
  room_lab_name?: string;
  class_group?: number;
  class_group_name?: string;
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

interface SubjectOption {
  id: number;
  code: string;
  name: string;
  department?: number;
}

interface TeacherOption {
  id: number;
  employee_id: string;
  full_name: string;
  department?: number;
}

interface ConflictItem {
  type?: string;
  message?: string;
  detail?: string;
  field?: string;
}

interface ConflictCheckResponse {
  has_conflicts?: boolean;
  conflicts?: ConflictItem[] | string[];
  detail?: string;
}

const DAYS: { value: number; label: string; short: string }[] = [
  { value: 0, label: "Monday", short: "Mon" },
  { value: 1, label: "Tuesday", short: "Tue" },
  { value: 2, label: "Wednesday", short: "Wed" },
  { value: 3, label: "Thursday", short: "Thu" },
  { value: 4, label: "Friday", short: "Fri" },
  { value: 5, label: "Saturday", short: "Sat" },
];

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

function formatTime(t?: string): string {
  if (!t) return "";
  return t.slice(0, 5);
}

function statusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case "published":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200";
    case "draft":
      return "bg-amber-50 text-amber-700 ring-1 ring-amber-200";
    case "archived":
      return "bg-slate-100 text-slate-600 ring-1 ring-slate-200";
    default:
      return "bg-slate-100 text-slate-700 ring-1 ring-slate-200";
  }
}

export interface TimetableManagerProps {
  role: UserRole;
}

export function TimetableManager({ role }: TimetableManagerProps) {
  const canEdit = role === "HOD" || role === "PRINCIPAL" || role === "ADMIN";

  const [viewMode, setViewMode] = useState<"weekly" | "daily">("weekly");
  const [selectedDay, setSelectedDay] = useState<number>(0);

  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [periodSlots, setPeriodSlots] = useState<PeriodSlot[]>([]);
  const [rooms, setRooms] = useState<RoomLab[]>([]);

  const [selectedDeptId, setSelectedDeptId] = useState<string>("");
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");

  const [versions, setVersions] = useState<TimetableVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [showVersionHistory, setShowVersionHistory] = useState(false);

  const [loading, setLoading] = useState(true);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Entry create/edit modal state
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [entryDay, setEntryDay] = useState<number>(0);
  const [entryPeriodId, setEntryPeriodId] = useState<string>("");
  const [entrySubjectId, setEntrySubjectId] = useState<string>("");
  const [entryTeacherId, setEntryTeacherId] = useState<string>("");
  const [entryRoomId, setEntryRoomId] = useState<string>("");
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [checkingConflict, setCheckingConflict] = useState(false);

  const loadMetadata = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const isStudent = role === "STUDENT";
      const [slotsRes, roomsRes, deptsRes, classesRes, subjectsRes, teachersRes] =
        await Promise.all([
          apiGet<PeriodSlot[] | { results?: PeriodSlot[] }>("/api/timetable/period-slots/").catch(
            () => []
          ),
          apiGet<RoomLab[] | { results?: RoomLab[] }>("/api/timetable/rooms/").catch(() => []),
          isStudent
            ? Promise.resolve([])
            : apiGet<DepartmentOption[] | { results?: DepartmentOption[] }>(
                "/api/institution/departments/"
              ).catch(() => []),
          apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
            "/api/academics/class-groups/"
          ).catch(() => []),
          isStudent
            ? Promise.resolve([])
            : apiGet<SubjectOption[] | { results?: SubjectOption[] }>(
                "/api/academics/subjects/"
              ).catch(() => []),
          isStudent
            ? Promise.resolve([])
            : apiGet<TeacherOption[] | { results?: TeacherOption[] }>(
                "/api/academics/teachers/"
              ).catch(() => []),
        ]);

      const slotsList = unwrapList(slotsRes).sort((a, b) => a.period_number - b.period_number);
      const roomsList = unwrapList(roomsRes);
      const deptsList = unwrapList(deptsRes);
      const classesList = unwrapList(classesRes);
      const subjectsList = unwrapList(subjectsRes);
      const teachersList = unwrapList(teachersRes);

      setPeriodSlots(slotsList);
      setRooms(roomsList);
      setDepartments(deptsList);
      setClassGroups(classesList);
      setSubjects(subjectsList);
      setTeachers(teachersList);

      if (classesList.length > 0 && !selectedClassId && role !== "TEACHER") {
        setSelectedClassId(String(classesList[0].id));
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to load timetable metadata.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [role, selectedClassId]);

  const filteredClassGroups = useMemo(() => {
    if (!selectedDeptId) return classGroups;
    return classGroups.filter((c) => String(c.department) === selectedDeptId);
  }, [classGroups, selectedDeptId]);

  const loadVersionsAndEntries = useCallback(async () => {
    setEntriesLoading(true);
    setError(null);
    try {
      if (role === "STUDENT" || role === "TEACHER") {
        // Read-only role view: fetch published schedule directly or via entries endpoint
        const params = new URLSearchParams();
        if (selectedClassId) params.set("class_group", selectedClassId);
        const query = params.toString() ? `?${params.toString()}` : "";
        const res = await apiGet<TimetableEntry[] | { results?: TimetableEntry[] }>(
          `/api/timetable/entries/${query}`
        );
        setEntries(unwrapList(res));
        setVersions([]);
        setSelectedVersionId("");
        return;
      }

      const vParams = new URLSearchParams();
      if (selectedDeptId) vParams.set("department", selectedDeptId);
      if (selectedClassId) vParams.set("class_group", selectedClassId);
      const vQuery = vParams.toString() ? `?${vParams.toString()}` : "";

      const versionsRes = await apiGet<TimetableVersion[] | { results?: TimetableVersion[] }>(
        `/api/timetable/versions/${vQuery}`
      );
      const versionList = unwrapList(versionsRes).sort((a, b) => b.version_number - a.version_number);
      setVersions(versionList);

      let activeVersionId = selectedVersionId;
      if (!activeVersionId || !versionList.some((v) => String(v.id) === activeVersionId)) {
        const draftOrPub =
          versionList.find((v) => v.status === "draft") ||
          versionList.find((v) => v.status === "published") ||
          versionList[0];
        activeVersionId = draftOrPub ? String(draftOrPub.id) : "";
        setSelectedVersionId(activeVersionId);
      }

      const eParams = new URLSearchParams();
      if (activeVersionId) eParams.set("version", activeVersionId);
      if (selectedTeacherId) eParams.set("teacher", selectedTeacherId);
      if (!activeVersionId && selectedClassId) eParams.set("class_group", selectedClassId);
      const eQuery = eParams.toString() ? `?${eParams.toString()}` : "";

      const entriesRes = await apiGet<TimetableEntry[] | { results?: TimetableEntry[] }>(
        `/api/timetable/entries/${eQuery}`
      );
      setEntries(unwrapList(entriesRes));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to load timetable schedule.";
      setError(msg);
    } finally {
      setEntriesLoading(false);
    }
  }, [role, selectedClassId, selectedDeptId, selectedTeacherId, selectedVersionId]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (!loading) {
      loadVersionsAndEntries();
    }
  }, [loading, loadVersionsAndEntries]);

  const currentVersion = useMemo(
    () => versions.find((v) => String(v.id) === selectedVersionId) || null,
    [versions, selectedVersionId]
  );

  const isDraftEditable = canEdit && currentVersion?.status === "draft";

  // Live conflict check when modal fields change
  useEffect(() => {
    if (!entryModalOpen || !currentVersion) return;
    if (!entryPeriodId || !entryTeacherId || !entryRoomId) {
      setConflicts([]);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setCheckingConflict(true);
      try {
        const res = await apiPost<ConflictCheckResponse>("/api/timetable/entries/check-conflicts/", {
          version: currentVersion.id,
          day_of_week: entryDay,
          period_slot: Number(entryPeriodId),
          teacher: Number(entryTeacherId),
          room_lab: Number(entryRoomId),
          class_group: currentVersion.class_group,
          exclude_entry_id: editingEntry?.id ?? undefined,
        });
        if (!active) return;
        const rawList = res?.conflicts ?? [];
        const messages = rawList.map((c) =>
          typeof c === "string" ? c : c.message || c.detail || "Scheduling conflict detected"
        );
        setConflicts(messages);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 409) {
          setConflicts([err.message]);
        } else {
          setConflicts([]);
        }
      } finally {
        if (active) setCheckingConflict(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    entryModalOpen,
    currentVersion,
    entryDay,
    entryPeriodId,
    entryTeacherId,
    entryRoomId,
    editingEntry,
  ]);

  function openCreateEntryModal(day: number, periodId?: number) {
    setEditingEntry(null);
    setEntryDay(day);
    setEntryPeriodId(periodId ? String(periodId) : periodSlots[0] ? String(periodSlots[0].id) : "");
    setEntrySubjectId(subjects[0] ? String(subjects[0].id) : "");
    setEntryTeacherId(teachers[0] ? String(teachers[0].id) : "");
    setEntryRoomId(rooms[0] ? String(rooms[0].id) : "");
    setConflicts([]);
    setEntryModalOpen(true);
  }

  function openEditEntryModal(entry: TimetableEntry) {
    setEditingEntry(entry);
    setEntryDay(entry.day_of_week);
    setEntryPeriodId(String(entry.period_slot));
    setEntrySubjectId(String(entry.subject));
    setEntryTeacherId(String(entry.teacher));
    setEntryRoomId(String(entry.room_lab));
    setConflicts([]);
    setEntryModalOpen(true);
  }

  async function handleCreateDraftVersion() {
    if (!selectedClassId) {
      setBanner({ type: "error", text: "Select a class group first to create a draft version." });
      return;
    }
    const cls = classGroups.find((c) => String(c.id) === selectedClassId);
    setActionBusy(true);
    setBanner(null);
    try {
      const created = await apiPost<TimetableVersion>("/api/timetable/versions/", {
        class_group: Number(selectedClassId),
        department: cls?.department ?? (selectedDeptId ? Number(selectedDeptId) : undefined),
      });
      setSelectedVersionId(String(created.id));
      setBanner({
        type: "success",
        text: `Created Draft v${created.version_number}. You can now add or edit timetable slots.`,
      });
      await loadVersionsAndEntries();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to create draft timetable version.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handlePublishVersion() {
    if (!currentVersion) return;
    setActionBusy(true);
    setBanner(null);
    try {
      await apiPost(`/api/timetable/versions/${currentVersion.id}/publish/`);
      setBanner({
        type: "success",
        text: `Published timetable v${currentVersion.version_number} successfully.`,
      });
      await loadVersionsAndEntries();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to publish timetable version.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!currentVersion) return;
    setActionBusy(true);
    setBanner(null);

    const payload = {
      version: currentVersion.id,
      day_of_week: entryDay,
      period_slot: Number(entryPeriodId),
      subject: Number(entrySubjectId),
      teacher: Number(entryTeacherId),
      room_lab: Number(entryRoomId),
    };

    try {
      if (editingEntry) {
        await apiPatch(`/api/timetable/entries/${editingEntry.id}/`, payload);
        setBanner({ type: "success", text: "Timetable slot updated." });
      } else {
        await apiPost("/api/timetable/entries/", payload);
        setBanner({ type: "success", text: "Timetable slot added to draft." });
      }
      setEntryModalOpen(false);
      await loadVersionsAndEntries();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to save timetable slot.";
      setConflicts([msg]);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteEntry(entryId: number) {
    setActionBusy(true);
    setBanner(null);
    try {
      await apiDelete(`/api/timetable/entries/${entryId}/`);
      setBanner({ type: "success", text: "Timetable slot removed." });
      await loadVersionsAndEntries();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to remove timetable slot.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  // Group entries by (day_of_week, period_slot)
  const entryMap = useMemo(() => {
    const map = new Map<string, TimetableEntry[]>();
    for (const entry of entries) {
      const key = `${entry.day_of_week}-${entry.period_slot}`;
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return map;
  }, [entries]);

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-4 py-3 text-sm",
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          )}
        >
          <span className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Controls & Filters Bar */}
      <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {(role === "PRINCIPAL" || role === "ADMIN") && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Department
                </label>
                <select
                  value={selectedDeptId}
                  onChange={(e) => {
                    setSelectedDeptId(e.target.value);
                    setSelectedClassId("");
                    setSelectedVersionId("");
                  }}
                  className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {role !== "TEACHER" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Class / Section
                </label>
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setSelectedVersionId("");
                  }}
                  className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">All Classes</option>
                  {filteredClassGroups.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {canEdit && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Filter by Teacher
                </label>
                <select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">All Teachers</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.full_name} ({t.employee_id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {canEdit && versions.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Version
                </label>
                <select
                  value={selectedVersionId}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={String(v.id)}>
                      v{v.version_number} ({v.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("weekly")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "weekly"
                    ? "bg-[#FFFFFF] text-[#0F2942] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Weekly
              </button>
              <button
                type="button"
                onClick={() => setViewMode("daily")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "daily"
                    ? "bg-[#FFFFFF] text-[#0F2942] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Daily
              </button>
            </div>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowVersionHistory((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <History className="h-3.5 w-3.5" />
                  History ({versions.length})
                </button>
                <button
                  type="button"
                  disabled={actionBusy || !selectedClassId}
                  onClick={handleCreateDraftVersion}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Draft
                </button>
                {currentVersion?.status === "draft" && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handlePublishVersion}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Publish v{currentVersion.version_number}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={loadVersionsAndEntries}
              disabled={entriesLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
              title="Refresh timetable"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", entriesLoading && "animate-spin")} />
            </button>
          </div>
        </div>

        {currentVersion && (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]">
            <span>
              Active Version:{" "}
              <strong className="text-[#0F172A]">v{currentVersion.version_number}</strong>
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase",
                statusBadgeClass(currentVersion.status)
              )}
            >
              {currentVersion.status}
            </span>
            {currentVersion.class_group_name && (
              <span>Class: {currentVersion.class_group_name}</span>
            )}
            {isDraftEditable && (
              <span className="text-[#1E3A8A]">
                Click any cell&apos;s + button to assign a period, or edit existing slots.
              </span>
            )}
          </div>
        )}
      </div>

      {/* Version History Drawer */}
      {canEdit && showVersionHistory && (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">Timetable Version History</h3>
            <button
              type="button"
              onClick={() => setShowVersionHistory(false)}
              className="text-xs text-[#64748B] hover:text-[#0F172A]"
            >
              Close
            </button>
          </div>
          {versions.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              No timetable versions found for the selected filter.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-semibold text-[#0F2942]">
                      v{v.version_number}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
                        statusBadgeClass(v.status)
                      )}
                    >
                      {v.status}
                    </span>
                    {v.class_group_name && (
                      <span className="text-[#0F172A]">{v.class_group_name}</span>
                    )}
                    {v.published_at && (
                      <span className="text-[#64748B]">
                        Published {new Date(v.published_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedVersionId(String(v.id))}
                    className={cn(
                      "rounded px-2.5 py-1 font-medium",
                      String(v.id) === selectedVersionId
                        ? "bg-[#0F2942] text-white"
                        : "border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC]"
                    )}
                  >
                    {String(v.id) === selectedVersionId ? "Viewing" : "View"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Grid / Daily View */}
      {loading || entriesLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-16 text-sm text-[#64748B]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading timetable...
        </div>
      ) : periodSlots.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
          No period slots configured yet. Contact an administrator to configure period timings.
        </div>
      ) : viewMode === "weekly" ? (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <th className="w-36 px-3 py-3 font-semibold text-[#0F2942]">Period</th>
                {DAYS.map((day) => (
                  <th key={day.value} className="px-3 py-3 font-semibold text-[#0F2942]">
                    {day.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {periodSlots.map((slot) => (
                <tr key={slot.id} className="align-top">
                  <td className="border-r border-[#E2E8F0] bg-[#F8FAFC]/60 px-3 py-3">
                    <p className="font-semibold text-[#0F172A]">
                      {slot.label || `Period ${slot.period_number}`}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-[#64748B]">
                      <Clock className="h-3 w-3" />
                      {formatTime(slot.start_time)}–{formatTime(slot.end_time)}
                    </p>
                  </td>
                  {DAYS.map((day) => {
                    const cellEntries = entryMap.get(`${day.value}-${slot.id}`) ?? [];
                    return (
                      <td
                        key={day.value}
                        className="min-w-[130px] border-r border-[#E2E8F0] p-2 last:border-r-0"
                      >
                        <div className="space-y-1.5">
                          {cellEntries.map((entry) => (
                            <div
                              key={entry.id}
                              className="group rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2 transition-colors hover:border-[#1E3A8A]/40"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <p className="font-semibold text-[#0F2942]">
                                  {entry.subject_code || entry.subject_name || `Subject #${entry.subject}`}
                                </p>
                                {isDraftEditable && (
                                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={() => openEditEntryModal(entry)}
                                      className="rounded p-0.5 text-[#64748B] hover:bg-white hover:text-[#1E3A8A]"
                                      title="Edit slot"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEntry(entry.id)}
                                      className="rounded p-0.5 text-[#64748B] hover:bg-white hover:text-red-600"
                                      title="Remove slot"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                              {entry.subject_name && entry.subject_code && (
                                <p className="truncate text-[11px] text-[#0F172A]">
                                  {entry.subject_name}
                                </p>
                              )}
                              <p className="mt-1 text-[11px] text-[#64748B]">
                                {entry.teacher_name || `Teacher #${entry.teacher}`}
                              </p>
                              <p className="font-mono text-[10px] text-[#1E3A8A]">
                                {entry.room_code ||
                                  entry.room_name ||
                                  entry.room_lab_code ||
                                  entry.room_lab_name ||
                                  `Room #${entry.room_lab}`}
                                {entry.class_group_name && role === "TEACHER"
                                  ? ` · ${entry.class_group_name}`
                                  : ""}
                              </p>
                            </div>
                          ))}
                          {isDraftEditable && (
                            <button
                              type="button"
                              onClick={() => openCreateEntryModal(day.value, slot.id)}
                              className="flex w-full items-center justify-center rounded-md border border-dashed border-[#E2E8F0] py-1.5 text-[11px] text-[#64748B] hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
                            >
                              <Plus className="mr-1 h-3 w-3" />
                              Add
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Daily View */
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {DAYS.map((day) => (
              <button
                key={day.value}
                type="button"
                onClick={() => setSelectedDay(day.value)}
                className={cn(
                  "rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors",
                  selectedDay === day.value
                    ? "bg-[#0F2942] text-white"
                    : "border border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
                )}
              >
                {day.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
            {periodSlots.map((slot) => {
              const cellEntries = entryMap.get(`${selectedDay}-${slot.id}`) ?? [];
              return (
                <div
                  key={slot.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="w-40 shrink-0">
                    <p className="text-sm font-semibold text-[#0F2942]">
                      {slot.label || `Period ${slot.period_number}`}
                    </p>
                    <p className="font-mono text-xs text-[#64748B]">
                      {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                    </p>
                  </div>

                  <div className="flex-1">
                    {cellEntries.length === 0 ? (
                      <p className="text-xs italic text-[#64748B]">No class scheduled</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {cellEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
                          >
                            <div>
                              <p className="text-sm font-semibold text-[#0F172A]">
                                {entry.subject_code ? `${entry.subject_code} — ` : ""}
                                {entry.subject_name || `Subject #${entry.subject}`}
                              </p>
                              <p className="text-xs text-[#64748B]">
                                {entry.teacher_name || `Teacher #${entry.teacher}`} ·{" "}
                                <span className="font-mono text-[#1E3A8A]">
                                  {entry.room_code ||
                                    entry.room_name ||
                                    entry.room_lab_code ||
                                    entry.room_lab_name ||
                                    `Room #${entry.room_lab}`}
                                </span>
                              </p>
                            </div>
                            {isDraftEditable && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditEntryModal(entry)}
                                  className="rounded p-1.5 text-[#64748B] hover:bg-white hover:text-[#1E3A8A]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  className="rounded p-1.5 text-[#64748B] hover:bg-white hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {isDraftEditable && (
                    <button
                      type="button"
                      onClick={() => openCreateEntryModal(selectedDay, slot.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Slot
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Timetable Entry Modal */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F2942]">
                {editingEntry ? "Edit Timetable Slot" : "Add Timetable Slot"}
              </h3>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">Day</label>
                  <select
                    value={entryDay}
                    onChange={(e) => setEntryDay(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {DAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">Period</label>
                  <select
                    required
                    value={entryPeriodId}
                    onChange={(e) => setEntryPeriodId(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {periodSlots.map((slot) => (
                      <option key={slot.id} value={String(slot.id)}>
                        {slot.label || `Period ${slot.period_number}`} (
                        {formatTime(slot.start_time)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Subject</label>
                <select
                  required
                  value={entrySubjectId}
                  onChange={(e) => setEntrySubjectId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">Select Subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Teacher</label>
                <select
                  required
                  value={entryTeacherId}
                  onChange={(e) => setEntryTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">Select Teacher</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.full_name} ({t.employee_id})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Room / Lab
                </label>
                <select
                  required
                  value={entryRoomId}
                  onChange={(e) => setEntryRoomId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">Select Room / Lab</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={String(r.id)}>
                      {r.code} — {r.name} ({r.room_type})
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Conflict Feedback */}
              {checkingConflict && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking teacher, room, and class conflicts...
                </div>
              )}

              {!checkingConflict && conflicts.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Conflict Detected
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {conflicts.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {!checkingConflict &&
                conflicts.length === 0 &&
                entryPeriodId &&
                entryTeacherId &&
                entryRoomId && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    No scheduling conflicts detected for this slot.
                  </div>
                )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || conflicts.length > 0}
                  className="rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {actionBusy ? "Saving..." : editingEntry ? "Update Slot" : "Add Slot"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
