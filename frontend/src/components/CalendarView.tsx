"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, apiDelete, apiGet, apiPost, type UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

export type CalendarEventType =
  | "semester_date"
  | "holiday"
  | "internal_exam"
  | "external_exam"
  | "lab_exam"
  | "event";

export interface CalendarEvent {
  id: number;
  title: string;
  description?: string;
  event_type: CalendarEventType | string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  scope: "college" | "department" | string;
  department?: number | null;
  department_code?: string | null;
  department_name?: string | null;
  created_by?: number | null;
  created_by_name?: string | null;
}

interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

const EVENT_TYPE_META: Record<
  string,
  { label: string; badgeClass: string; dotClass: string }
> = {
  semester_date: {
    label: "Semester Date",
    badgeClass: "bg-blue-50 text-blue-700 ring-1 ring-blue-200",
    dotClass: "bg-blue-600",
  },
  holiday: {
    label: "Holiday",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    dotClass: "bg-emerald-600",
  },
  internal_exam: {
    label: "Internal Exam",
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    dotClass: "bg-amber-600",
  },
  external_exam: {
    label: "External Exam",
    badgeClass: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
    dotClass: "bg-rose-600",
  },
  lab_exam: {
    label: "Lab Exam",
    badgeClass: "bg-purple-50 text-purple-700 ring-1 ring-purple-200",
    dotClass: "bg-purple-600",
  },
  event: {
    label: "Event",
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
    dotClass: "bg-slate-600",
  },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function formatDateRange(start: string, end: string): string {
  if (!start) return "";
  if (!end || start === end) return start;
  return `${start} to ${end}`;
}

export interface CalendarViewProps {
  role: UserRole;
}

export function CalendarView({ role }: CalendarViewProps) {
  const canManage = role === "HOD" || role === "PRINCIPAL" || role === "ADMIN";
  const isCollegeAdmin = role === "PRINCIPAL" || role === "ADMIN";

  const today = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth()); // 0-indexed
  const [viewMode, setViewMode] = useState<"month" | "list">("month");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Selected event detail modal
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  // Create event modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<CalendarEventType>("event");
  const [startDate, setStartDate] = useState(
    toIsoDate(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const [endDate, setEndDate] = useState(
    toIsoDate(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const [scope, setScope] = useState<"college" | "department">(
    role === "HOD" ? "department" : "college"
  );
  const [departmentId, setDepartmentId] = useState<string>("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [eventsRes, deptsRes] = await Promise.all([
        apiGet<CalendarEvent[] | { results?: CalendarEvent[] }>("/api/calendar/events/"),
        canManage
          ? apiGet<DepartmentOption[] | { results?: DepartmentOption[] }>(
              "/api/institution/departments/"
            ).catch(() => [])
          : Promise.resolve([]),
      ]);
      const list = unwrapList(eventsRes).sort((a, b) =>
        a.start_date.localeCompare(b.start_date)
      );
      setEvents(list);
      const deptList = unwrapList(deptsRes);
      setDepartments(deptList);
      if (deptList.length > 0 && !departmentId) {
        setDepartmentId(String(deptList[0].id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load academic calendar.");
    } finally {
      setLoading(false);
    }
  }, [canManage, departmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredEvents = useMemo(() => {
    if (typeFilter === "all") return events;
    return events.filter((ev) => ev.event_type === typeFilter);
  }, [events, typeFilter]);

  const monthLabel = useMemo(() => {
    return new Date(currentYear, currentMonth, 1).toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
  }, [currentYear, currentMonth]);

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null }[] = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: toIsoDate(currentYear, currentMonth, d) });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null });
    }
    return cells;
  }, [currentYear, currentMonth]);

  function prevMonth() {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  }

  function goToday() {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await apiPost("/api/calendar/events/", {
        title: title.trim(),
        description: description.trim(),
        event_type: eventType,
        start_date: startDate,
        end_date: endDate || startDate,
        scope: isCollegeAdmin ? scope : "department",
        department:
          (isCollegeAdmin ? scope : "department") === "department" && departmentId
            ? Number(departmentId)
            : null,
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setBanner({ type: "success", text: "Calendar event created." });
      await loadData();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to create calendar event.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEvent(eventId: number) {
    setBusy(true);
    setBanner(null);
    try {
      await apiDelete(`/api/calendar/events/${eventId}/`);
      setSelectedEvent(null);
      setBanner({ type: "success", text: "Calendar event deleted." });
      await loadData();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to delete calendar event.",
      });
    } finally {
      setBusy(false);
    }
  }

  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());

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
          <button type="button" onClick={() => setBanner(null)} className="rounded p-1">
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

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          {viewMode === "month" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0F172A] hover:bg-[#F8FAFC]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[140px] text-center text-sm font-bold text-[#0F2942]">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0F172A] hover:bg-[#F8FAFC]"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goToday}
                className="ml-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                Today
              </button>
            </div>
          )}

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="all">All Event Types</option>
            {Object.entries(EVENT_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                viewMode === "month"
                  ? "bg-[#FFFFFF] text-[#0F2942] shadow-sm"
                  : "text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                viewMode === "list"
                  ? "bg-[#FFFFFF] text-[#0F2942] shadow-sm"
                  : "text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Event
            </button>
          )}
        </div>
      </div>

      {/* Calendar Content */}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-16 text-sm text-[#64748B]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading calendar events...
        </div>
      ) : viewMode === "month" ? (
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          <div className="grid grid-cols-7 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            {WEEKDAYS.map((dayName) => (
              <div
                key={dayName}
                className="px-2 py-2.5 text-center text-xs font-semibold text-[#0F2942]"
              >
                {dayName}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#E2E8F0]">
            {calendarDays.map((cell, idx) => {
              const dayEvents = cell.iso
                ? filteredEvents.filter(
                    (ev) => ev.start_date <= cell.iso! && (ev.end_date || ev.start_date) >= cell.iso!
                  )
                : [];
              const isToday = cell.iso === todayIso;

              return (
                <div
                  key={idx}
                  className={cn(
                    "min-h-[104px] p-2",
                    cell.day ? "bg-[#FFFFFF]" : "bg-[#F8FAFC]/60"
                  )}
                >
                  {cell.day && (
                    <>
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                            isToday
                              ? "bg-[#0F2942] text-white"
                              : "text-[#0F172A]"
                          )}
                        >
                          {cell.day}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map((ev) => {
                          const meta = EVENT_TYPE_META[ev.event_type] || EVENT_TYPE_META.event;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => setSelectedEvent(ev)}
                              className={cn(
                                "block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium",
                                meta.badgeClass
                              )}
                              title={ev.title}
                            >
                              {ev.title}
                            </button>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <p className="px-1 text-[10px] font-medium text-[#64748B]">
                            +{dayEvents.length - 3} more
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* List View */
        <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          {filteredEvents.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No calendar events match the selected filter.
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const meta = EVENT_TYPE_META[ev.event_type] || EVENT_TYPE_META.event;
              const canDeleteThis =
                role === "ADMIN" ||
                role === "PRINCIPAL" ||
                (role === "HOD" && ev.scope === "department");

              return (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-start justify-between gap-4 p-4 hover:bg-[#F8FAFC]/60"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          meta.badgeClass
                        )}
                      >
                        {meta.label}
                      </span>
                      <span className="rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-[#64748B] ring-1 ring-[#E2E8F0]">
                        {ev.scope === "department"
                          ? ev.department_code || ev.department_name || "Department"
                          : "College-Wide"}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[#0F172A]">{ev.title}</h4>
                    {ev.description && (
                      <p className="text-xs text-[#64748B]">{ev.description}</p>
                    )}
                    <p className="font-mono text-xs text-[#1E3A8A]">
                      {formatDateRange(ev.start_date, ev.end_date)}
                    </p>
                  </div>

                  {canDeleteThis && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteEvent(ev.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Event Details Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <span
                  className={cn(
                    "inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    (EVENT_TYPE_META[selectedEvent.event_type] || EVENT_TYPE_META.event).badgeClass
                  )}
                >
                  {(EVENT_TYPE_META[selectedEvent.event_type] || EVENT_TYPE_META.event).label}
                </span>
                <h3 className="mt-2 text-base font-bold text-[#0F2942]">{selectedEvent.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="font-mono text-xs text-[#1E3A8A]">
              {formatDateRange(selectedEvent.start_date, selectedEvent.end_date)}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Scope:{" "}
              {selectedEvent.scope === "department"
                ? selectedEvent.department_name || selectedEvent.department_code || "Department"
                : "College-Wide"}
            </p>
            {selectedEvent.description && (
              <p className="mt-3 rounded-lg bg-[#F8FAFC] p-3 text-sm text-[#0F172A]">
                {selectedEvent.description}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              {(role === "ADMIN" ||
                role === "PRINCIPAL" ||
                (role === "HOD" && selectedEvent.scope === "department")) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteEvent(selectedEvent.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Event Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F2942]">Add Calendar Event</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Mid-Semester Examinations"
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Event Type
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {Object.entries(EVENT_TYPE_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">Scope</label>
                  <select
                    value={isCollegeAdmin ? scope : "department"}
                    disabled={!isCollegeAdmin}
                    onChange={(e) => setScope(e.target.value as "college" | "department")}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none disabled:bg-[#F8FAFC]"
                  >
                    {isCollegeAdmin && <option value="college">College-Wide</option>}
                    <option value="department">Department</option>
                  </select>
                </div>
              </div>

              {(scope === "department" || !isCollegeAdmin) && departments.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Department
                  </label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">End Date</label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional details or instructions..."
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {busy ? "Creating..." : "Create Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
