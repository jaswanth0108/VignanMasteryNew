"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Laptop,
  Loader2,
  Maximize2,
  MonitorX,
  Play,
  RefreshCw,
  Shield,
  Trophy,
  Wifi,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { StudentExamItem } from "@/app/portal/student/exams/page";

interface StartExamResponse {
  id?: number;
  attempt_id?: number;
  attempt?: { id?: number };
}

type ContestFilter = "all" | "active" | "upcoming" | "completed";

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

function getContestBucket(exam: StudentExamItem): "active" | "upcoming" | "completed" {
  const status = (exam.status || "").toLowerCase();
  const now = Date.now();
  const start = new Date(exam.start_at).getTime();
  const end = new Date(exam.end_at).getTime();

  if (["closed", "evaluated", "released", "cancelled"].includes(status)) {
    return "completed";
  }
  if (status === "published") {
    if (!Number.isNaN(end) && now > end) return "completed";
    if (!Number.isNaN(start) && now < start) return "upcoming";
    return "active";
  }
  if (status === "paused") return "active";
  if (!Number.isNaN(start) && now < start) return "upcoming";
  if (!Number.isNaN(end) && now > end) return "completed";
  return "upcoming";
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

interface DeviceChecks {
  viewportOk: boolean;
  desktopUaOk: boolean;
  fullscreenSupported: boolean;
  online: boolean;
  viewportWidth: number;
}

function runDeviceChecks(): DeviceChecks {
  if (typeof window === "undefined") {
    return {
      viewportOk: true,
      desktopUaOk: true,
      fullscreenSupported: true,
      online: true,
      viewportWidth: 1280,
    };
  }
  const viewportWidth = window.innerWidth;
  const viewportOk = viewportWidth >= 1024;
  const desktopUaOk = !/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ""
  );
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const fullscreenSupported = Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
  return {
    viewportOk,
    desktopUaOk,
    fullscreenSupported,
    online: navigator.onLine,
    viewportWidth,
  };
}

export default function StudentContestsPage() {
  const router = useRouter();
  const [contests, setContests] = useState<StudentExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<ContestFilter>("all");

  const [selectedContest, setSelectedContest] = useState<StudentExamItem | null>(null);
  const [deviceChecks, setDeviceChecks] = useState<DeviceChecks>(runDeviceChecks);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const loadContests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<StudentExamItem[] | { results?: StudentExamItem[] }>("/api/exams/");
      const all = unwrapList(data);
      const filtered = all.filter(
        (item) =>
          item.exam_type === "timed_contest" ||
          item.exam_type === "combined" ||
          item.leaderboard_visible === true
      );
      setContests(filtered);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load coding contests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContests();
  }, [loadContests]);

  useEffect(() => {
    if (!selectedContest) return;
    const refresh = () => setDeviceChecks(runDeviceChecks());
    refresh();
    window.addEventListener("resize", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("resize", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [selectedContest]);

  const counts = useMemo(() => {
    let active = 0;
    let upcoming = 0;
    let completed = 0;
    for (const c of contests) {
      const b = getContestBucket(c);
      if (b === "active") active++;
      else if (b === "upcoming") upcoming++;
      else completed++;
    }
    return { all: contests.length, active, upcoming, completed };
  }, [contests]);

  const visibleContests = useMemo(() => {
    if (filterTab === "all") return contests;
    return contests.filter((c) => getContestBucket(c) === filterTab);
  }, [contests, filterTab]);

  const canStartContest =
    deviceChecks.viewportOk &&
    deviceChecks.desktopUaOk &&
    deviceChecks.fullscreenSupported &&
    deviceChecks.online;

  async function handleStartContest() {
    if (!selectedContest || !canStartContest) return;
    setStarting(true);
    setStartError(null);
    try {
      const res = await apiPost<StartExamResponse>(
        `/api/exams/${selectedContest.id}/start/`,
        {
          viewport_width: window.innerWidth,
          user_agent: navigator.userAgent,
        }
      );
      const attemptId = res?.id ?? res?.attempt_id ?? res?.attempt?.id;
      if (!attemptId) {
        router.push(`/portal/student/exams/${selectedContest.id}/take`);
        return;
      }
      router.push(
        `/portal/student/exams/${selectedContest.id}/take?attempt=${attemptId}`
      );
    } catch (err) {
      setStartError(
        err instanceof ApiError
          ? err.message
          : "Unable to enter contest. Please try again."
      );
    } finally {
      setStarting(false);
    }
  }

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Coding Contests & Combined Challenges"
      subtitle="Compete in timed programming contests and view post-contest leaderboards"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "active", label: `Live (${counts.active})` },
                { id: "upcoming", label: `Upcoming (${counts.upcoming})` },
                { id: "completed", label: `Ended (${counts.completed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={cn(
                  "rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors",
                  filterTab === tab.id
                    ? "bg-[#0F2942] text-white"
                    : "text-[#64748B] hover:text-[#0F172A]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/portal/student/exams"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <FileText className="h-4 w-4 text-[#0F2942]" />
              All Exams
            </Link>
            <button
              type="button"
              onClick={loadContests}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-16 text-sm text-[#64748B]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0F2942]" />
            Loading contests...
          </div>
        ) : visibleContests.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center">
            <Trophy className="mx-auto h-10 w-10 text-amber-500" />
            <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
              No coding contests available
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              Check back later for scheduled contests or view your regular exams.
            </p>
            <Link
              href="/portal/student/exams"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
            >
              Go to Exams
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleContests.map((contest) => {
              const bucket = getContestBucket(contest);
              const isPaused = contest.status?.toLowerCase() === "paused";
              const isResume =
                Boolean(contest.active_attempt_id) ||
                contest.my_attempt_status === "in_progress";
              const hasSubmittedAttempt =
                contest.my_attempt_status === "submitted" ||
                contest.my_attempt_status === "auto_submitted" ||
                contest.my_attempt_status === "evaluated";

              return (
                <div
                  key={contest.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        <Trophy className="h-3.5 w-3.5" />
                        {contest.exam_type === "combined"
                          ? "Combined Contest (MCQ + Coding)"
                          : contest.exam_type === "c_lab"
                            ? "Coding Lab Exam"
                            : "Timed Coding Contest"}
                      </span>

                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          bucket === "active" && !isPaused
                            ? "bg-emerald-50 text-emerald-700"
                            : isPaused
                              ? "bg-amber-50 text-amber-700"
                              : bucket === "upcoming"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-slate-100 text-slate-600"
                        )}
                      >
                        {isPaused
                          ? "Paused"
                          : bucket === "active"
                            ? "Live Now"
                            : bucket === "upcoming"
                              ? "Upcoming"
                              : "Ended"}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                      {contest.title}
                    </h3>
                    {contest.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-[#64748B]">
                        {contest.description}
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>Duration: {contest.duration_minutes} mins</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>Max Score: {contest.total_marks}</span>
                      </div>
                      <div className="col-span-2 flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>
                          {formatDateTime(contest.start_at)} —{" "}
                          {formatDateTime(contest.end_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
                    <div className="text-xs text-[#64748B]">
                      {contest.result_published &&
                        contest.my_score !== null &&
                        contest.my_score !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Your Score: {contest.my_score} / {contest.total_marks}
                          </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                      {bucket === "completed" && (
                        <Link
                          href={`/portal/student/contests/${contest.id}/leaderboard`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          View Leaderboard
                        </Link>
                      )}

                      {bucket === "active" && !isPaused && !hasSubmittedAttempt && (
                        <button
                          type="button"
                          onClick={() => {
                            setStartError(null);
                            setSelectedContest(contest);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {isResume ? "Resume Contest" : "Enter Contest"}
                        </button>
                      )}

                      {bucket === "upcoming" && (
                        <button
                          type="button"
                          onClick={() => {
                            setStartError(null);
                            setSelectedContest(contest);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC]"
                        >
                          View Instructions
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Instructions & Desktop Check Modal */}
      {selectedContest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
                  Contest Rules &amp; System Check
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                  {selectedContest.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedContest(null)}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8FAFC]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="whitespace-pre-line rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#64748B]">
                {selectedContest.instructions?.trim() ||
                  "1. Full-screen mode is mandatory for the entire contest.\n2. Exiting full-screen 3 times triggers automatic submission.\n3. Tie-breaks prioritize higher coding score followed by earlier submission time.\n4. Hidden test cases are evaluated on Submit; public test cases can be run anytime."}
              </div>

              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                  <Shield className="h-4 w-4 text-[#0F2942]" />
                  Pre-Contest Desktop &amp; Browser Check
                </h3>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
                      deviceChecks.viewportOk
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    {deviceChecks.viewportOk ? (
                      <Laptop className="h-4 w-4 shrink-0" />
                    ) : (
                      <MonitorX className="h-4 w-4 shrink-0" />
                    )}
                    <span>Desktop Viewport ({deviceChecks.viewportWidth}px &ge; 1024px)</span>
                  </div>
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
                      deviceChecks.desktopUaOk
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    {deviceChecks.desktopUaOk ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <MonitorX className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {deviceChecks.desktopUaOk
                        ? "Desktop Browser Verified"
                        : "Mobile Device Blocked"}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
                      deviceChecks.fullscreenSupported
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    <Maximize2 className="h-4 w-4 shrink-0" />
                    <span>
                      {deviceChecks.fullscreenSupported
                        ? "Full-Screen Supported"
                        : "Full-Screen Unavailable"}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
                      deviceChecks.online
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    <Wifi className="h-4 w-4 shrink-0" />
                    <span>{deviceChecks.online ? "Online" : "Offline"}</span>
                  </div>
                </div>
              </div>

              {startError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{startError}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setSelectedContest(null)}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                Close
              </button>
              {getContestBucket(selectedContest) === "active" && (
                <button
                  type="button"
                  onClick={handleStartContest}
                  disabled={!canStartContest || starting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Starting...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      {selectedContest.active_attempt_id ||
                      selectedContest.my_attempt_status === "in_progress"
                        ? "Resume Contest"
                        : "Start Contest"}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
