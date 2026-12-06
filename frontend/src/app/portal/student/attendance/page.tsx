"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost } from "@/lib/api";

interface SubjectAttendance {
  code: string;
  subject: string;
  attended: number;
  held: number;
  pct: number;
  skippable: number;
  needed_for_75: number;
}

interface DailyAttendance {
  date: string;
  attended: number;
  held: number;
  pct: number;
  status: string;
}

interface AttendanceMeResponse {
  reg_no: string;
  provider: string;
  is_demo: boolean;
  overall_pct: number;
  attended: number;
  held: number;
  skippable: number;
  subject_wise: SubjectAttendance[];
  daily_history: DailyAttendance[];
  synced_at: string;
}

function getStatusBadge(pct: number) {
  if (pct >= 75) {
    return {
      label: "Eligible (>= 75%)",
      className: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    };
  }
  if (pct >= 65) {
    return {
      label: "Condonation Zone",
      className: "bg-amber-50 text-amber-800 ring-amber-200",
    };
  }
  return {
    label: "Shortage (< 65%)",
    className: "bg-red-50 text-red-800 ring-red-200",
  };
}

function formatSyncTime(iso: string | undefined): string {
  if (!iso) return "Not synced yet";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function StudentAttendancePage() {
  const [data, setData] = useState<AttendanceMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet<AttendanceMeResponse>("/api/attendance/me/");
      setData(response);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to load attendance data right now. Please try again.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      const response = await apiPost<AttendanceMeResponse>("/api/attendance/refresh/");
      setData(response);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Unable to refresh attendance right now. Please try again.";
      setError(message);
    } finally {
      setRefreshing(false);
    }
  }

  const subjects = data?.subject_wise ?? [];
  const dailyHistory = data?.daily_history ?? [];
  const totalAttended = data?.attended ?? 0;
  const totalHeld = data?.held ?? 0;
  const overallPct = data?.overall_pct ?? 0;
  const overallSkippable = data?.skippable ?? 0;
  const overallBadge = getStatusBadge(overallPct);
  const subjectsBelow75 = subjects.filter(
    (s) => (s.held > 0 ? (s.attended / s.held) * 100 : 0) < 75
  ).length;

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Attendance"
      subtitle="Subject-wise attendance summary, daily history, and 75% eligibility calculator"
    >
      <div className="space-y-6">
        {/* Demo Mode Banner */}
        {data?.is_demo && (
          <div
            role="status"
            className="flex flex-col justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-amber-950">
                  Demo Mode — Simulated Attendance Provider
                </p>
                <p className="mt-0.5 text-xs text-amber-900">
                  Showing sample attendance metrics from the{" "}
                  <span className="font-mono font-semibold">{data.provider}</span> provider for{" "}
                  <span className="font-mono font-semibold">{data.reg_no}</span>. Live tracker sync
                  is disabled by default.
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center rounded bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
              Demo Mode
            </span>
          </div>
        )}

        {/* Sync Status & Refresh Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <Clock className="h-4 w-4 text-[#1E3A8A]" aria-hidden="true" />
            <span>
              Last synced:{" "}
              <span className="font-semibold text-[#0F2942]">
                {loading ? "Syncing..." : formatSyncTime(data?.synced_at)}
              </span>
            </span>
            {data?.provider && (
              <span className="rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                {data.provider}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F2942] shadow-sm transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-red-950">Attendance Tracker Unavailable</p>
                <p className="mt-0.5 text-xs text-red-800">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadAttendance}
              disabled={loading}
              className="shrink-0 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-60"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !data ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-white p-5"
              />
            ))}
          </div>
        ) : (
          <>
            {/* Summary KPI Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Overall Attendance
                </p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-[#0F2942]">
                    {overallPct.toFixed(1)}%
                  </span>
                  <span
                    className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ${overallBadge.className}`}
                  >
                    {overallBadge.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">Minimum required: 75.0%</p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Periods Attended / Held
                </p>
                <p className="mt-2 text-3xl font-bold text-[#0F2942]">
                  {totalAttended}{" "}
                  <span className="text-lg font-normal text-[#64748B]">/ {totalHeld}</span>
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Missed: {Math.max(0, totalHeld - totalAttended)} periods
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Skippable Periods (75% Floor)
                </p>
                <p className="mt-2 text-3xl font-bold text-emerald-700">{overallSkippable}</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Safe buffer before dropping below 75%
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Subjects Below 75%
                </p>
                <p className="mt-2 text-3xl font-bold text-amber-700">{subjectsBelow75}</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Out of {subjects.length} enrolled subjects
                </p>
              </div>
            </section>

            {/* Subject-wise Breakdown Table */}
            <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
                <div className="flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-[#0F2942]">
                    Subject-wise Attendance Breakdown
                  </h2>
                </div>
                {data?.is_demo && (
                  <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                    Demo Data
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E2E8F0] text-sm">
                  <thead className="bg-[#F8FAFC]">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Code
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Subject
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Attended
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Held
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Percentage
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Skippable / Needed
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
                    {subjects.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-8 text-center text-sm text-[#64748B]"
                        >
                          No subject-wise attendance records available.
                        </td>
                      </tr>
                    ) : (
                      subjects.map((row) => {
                        const pct =
                          row.held > 0 ? Math.round((row.attended / row.held) * 1000) / 10 : 0;
                        const badge = getStatusBadge(pct);
                        return (
                          <tr key={row.code} className="hover:bg-[#F8FAFC]">
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                              {row.code}
                            </td>
                            <td className="px-4 py-3 font-medium text-[#0F172A]">
                              {row.subject}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#0F172A]">
                              {row.attended}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#64748B]">
                              {row.held}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-[#0F2942]">
                              {pct.toFixed(1)}%
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right text-xs">
                              {row.needed_for_75 > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Attend next {row.needed_for_75}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Can skip {row.skippable}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span
                                className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ring-1 ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Daily Attendance History */}
            <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-[#0F2942]">
                    Recent Daily Attendance History
                  </h2>
                </div>
                <span className="text-xs text-[#64748B]">
                  Last {dailyHistory.length} instructional days
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E2E8F0] text-sm">
                  <thead className="bg-[#F8FAFC]">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Date
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Attended
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Held
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Daily %
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
                    {dailyHistory.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-sm text-[#64748B]"
                        >
                          No daily attendance history available.
                        </td>
                      </tr>
                    ) : (
                      dailyHistory.map((day) => (
                        <tr key={day.date} className="hover:bg-[#F8FAFC]">
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                            {day.date}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#0F172A]">
                            {day.attended}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#64748B]">
                            {day.held}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-[#0F2942]">
                            {day.pct.toFixed(1)}%
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ring-1 ${
                                day.status === "PRESENT"
                                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                  : "bg-amber-50 text-amber-800 ring-amber-200"
                              }`}
                            >
                              {day.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </PortalShell>
  );
}