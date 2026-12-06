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
  Code2,
  Download,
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
import { ApiError, apiGet, apiPost, getApiUrl, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface StudentExamItem {
  id: number;
  title: string;
  description?: string;
  instructions?: string;
  exam_type: string;
  subject_name?: string | null;
  subject_code?: string | null;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  total_marks: number;
  negative_marking?: boolean;
  allowed_languages?: string[];
  max_attempts?: number;
  security_mode?: string;
  leaderboard_visible?: boolean;
  result_published?: boolean;
  status: string;
  active_attempt_id?: number | null;
  my_attempt_id?: number | null;
  my_attempt_status?: string | null;
  my_score?: number | null;
  attempts_used?: number;
}

interface StartExamResponse {
  id?: number;
  attempt_id?: number;
  attempt?: { id?: number };
  detail?: string;
}

type FilterTab = "all" | "active" | "upcoming" | "completed";

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

function getExamBucket(exam: StudentExamItem): "active" | "upcoming" | "completed" {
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
  if (status === "paused") {
    return "active";
  }
  if (!Number.isNaN(start) && now < start) return "upcoming";
  if (!Number.isNaN(end) && now > end) return "completed";
  return "upcoming";
}

function formatExamType(examType: string): string {
  const map: Record<string, string> = {
    coding: "Coding Exam",
    mcq: "MCQ Exam",
    c_lab: "C Lab",
    java_lab: "Java Lab",
    prog_lab: "Programming Lab",
    combined: "Combined (MCQ + Coding)",
    internal: "Internal Exam",
    external: "External Exam",
    timed_contest: "Timed Contest",
    custom: "Custom Assessment",
  };
  return map[examType] || examType.replace(/_/g, " ").toUpperCase();
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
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
  const online = navigator.onLine;
  return { viewportOk, desktopUaOk, fullscreenSupported, online, viewportWidth };
}

export default function StudentExamsPage() {
  const router = useRouter();
  const [exams, setExams] = useState<StudentExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  const [selectedExam, setSelectedExam] = useState<StudentExamItem | null>(null);
  const [deviceChecks, setDeviceChecks] = useState<DeviceChecks>(runDeviceChecks);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [downloadingSebId, setDownloadingSebId] = useState<number | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<StudentExamItem[] | { results?: StudentExamItem[] }>("/api/exams/");
      setExams(unwrapList(data));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load exams.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  useEffect(() => {
    if (!selectedExam) return;
    const refreshChecks = () => setDeviceChecks(runDeviceChecks());
    refreshChecks();
    window.addEventListener("resize", refreshChecks);
    window.addEventListener("online", refreshChecks);
    window.addEventListener("offline", refreshChecks);
    return () => {
      window.removeEventListener("resize", refreshChecks);
      window.removeEventListener("online", refreshChecks);
      window.removeEventListener("offline", refreshChecks);
    };
  }, [selectedExam]);

  const counts = useMemo(() => {
    let active = 0;
    let upcoming = 0;
    let completed = 0;
    for (const exam of exams) {
      const b = getExamBucket(exam);
      if (b === "active") active++;
      else if (b === "upcoming") upcoming++;
      else completed++;
    }
    return { all: exams.length, active, upcoming, completed };
  }, [exams]);

  const filteredExams = useMemo(() => {
    if (filterTab === "all") return exams;
    return exams.filter((e) => getExamBucket(e) === filterTab);
  }, [exams, filterTab]);

  const canStartExam =
    deviceChecks.viewportOk &&
    deviceChecks.desktopUaOk &&
    deviceChecks.fullscreenSupported &&
    deviceChecks.online;

  async function handleDownloadSebConfig(examId: number) {
    setDownloadingSebId(examId);
    setError(null);
    setStartError(null);
    try {
      const token = getAuthToken();
      const res = await fetch(getApiUrl(`/api/exams/${examId}/seb-config/`), {
        method: "GET",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Failed to download .seb config (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `exam-${examId}.seb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to download .seb configuration.";
      setStartError(msg);
      setError(msg);
    } finally {
      setDownloadingSebId(null);
    }
  }

  async function handleStartExam() {
    if (!selectedExam || !canStartExam) return;
    setStarting(true);
    setStartError(null);
    try {
      const res = await apiPost<StartExamResponse>(`/api/exams/${selectedExam.id}/start/`, {
        viewport_width: window.innerWidth,
        user_agent: navigator.userAgent,
      });
      const attemptId = res?.id ?? res?.attempt_id ?? res?.attempt?.id;
      if (!attemptId) {
        router.push(`/portal/student/exams/${selectedExam.id}/take`);
        return;
      }
      router.push(`/portal/student/exams/${selectedExam.id}/take?attempt=${attemptId}`);
    } catch (err) {
      setStartError(
        err instanceof ApiError
          ? err.message
          : "Unable to start exam. Please check your eligibility or try again."
      );
    } finally {
      setStarting(false);
    }
  }

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Exams & Assessments"
      subtitle="View scheduled exams, lab assessments, and launch proctored attempts"
    >
      <div className="space-y-6">
        {/* Filter tabs & refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "active", label: `Active (${counts.active})` },
                { id: "upcoming", label: `Upcoming (${counts.upcoming})` },
                { id: "completed", label: `Completed (${counts.completed})` },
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
              href="/portal/student/contests"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Trophy className="h-4 w-4 text-amber-600" />
              Coding Contests
            </Link>
            <button
              type="button"
              onClick={loadExams}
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
            Loading scheduled exams...
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center">
            <FileText className="mx-auto h-10 w-10 text-[#64748B]" />
            <h3 className="mt-3 text-base font-semibold text-[#0F172A]">No exams found</h3>
            <p className="mt-1 text-sm text-[#64748B]">
              There are no exams in this category right now.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredExams.map((exam) => {
              const bucket = getExamBucket(exam);
              const isPaused = exam.status?.toLowerCase() === "paused";
              const isResume =
                Boolean(exam.active_attempt_id) ||
                exam.my_attempt_status === "in_progress";
              const hasSubmittedAttempt =
                exam.my_attempt_status === "submitted" ||
                exam.my_attempt_status === "auto_submitted" ||
                exam.my_attempt_status === "evaluated";

              return (
                <div
                  key={exam.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm transition hover:border-slate-300"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-[#0F2942]">
                          <Code2 className="h-3.5 w-3.5" />
                          {formatExamType(exam.exam_type)}
                        </span>
                        {exam.subject_code && (
                          <span className="rounded-md border border-[#E2E8F0] px-2 py-0.5 text-xs font-medium text-[#64748B]">
                            {exam.subject_code}
                          </span>
                        )}
                      </div>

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
                            ? "Active Now"
                            : bucket === "upcoming"
                              ? "Upcoming"
                              : "Completed"}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                      {exam.title}
                    </h3>
                    {exam.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-[#64748B]">
                        {exam.description}
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>Duration: {exam.duration_minutes} mins</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>Total Marks: {exam.total_marks}</span>
                      </div>
                      <div className="col-span-2 flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-[#0F2942]" />
                        <span>
                          Window: {formatDateTime(exam.start_at)} — {formatDateTime(exam.end_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      {exam.result_published && exam.my_score !== null && exam.my_score !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Score: {exam.my_score} / {exam.total_marks}
                        </span>
                      )}
                      {hasSubmittedAttempt && !exam.result_published && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                          Submitted (Results Pending)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {exam.security_mode === "seb" && bucket !== "completed" && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadSebConfig(exam.id)}
                          disabled={downloadingSebId === exam.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                        >
                          {downloadingSebId === exam.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          .seb Config
                        </button>
                      )}

                      {bucket === "completed" && exam.leaderboard_visible && (
                        <Link
                          href={`/portal/student/contests/${exam.id}/leaderboard`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC]"
                        >
                          <Trophy className="h-3.5 w-3.5 text-amber-600" />
                          Leaderboard
                        </Link>
                      )}

                      {bucket === "active" && !isPaused && !hasSubmittedAttempt && (
                        <button
                          type="button"
                          onClick={() => {
                            setStartError(null);
                            setSelectedExam(exam);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E3A8A]"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {isResume ? "Resume Exam" : "Start Exam"}
                        </button>
                      )}

                      {bucket === "upcoming" && (
                        <button
                          type="button"
                          onClick={() => {
                            setStartError(null);
                            setSelectedExam(exam);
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

      {/* Instructions & Pre-Exam Desktop/Browser Check Modal */}
      {selectedExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  {formatExamType(selectedExam.exam_type)}
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                  {selectedExam.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExam(null)}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Exam metadata */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-[#64748B]">Duration</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A]">
                    {selectedExam.duration_minutes} mins
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Total Marks</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A]">
                    {selectedExam.total_marks}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Negative Marking</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A]">
                    {selectedExam.negative_marking ? "Enabled" : "None"}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B]">Security Mode</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A]">
                    {selectedExam.security_mode === "seb"
                      ? "SEB / Strict"
                      : "Full-Screen Proctored"}
                  </p>
                </div>
              </div>

              {/* Instructions */}
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Exam Instructions
                </h3>
                <div className="mt-2 whitespace-pre-line rounded-lg border border-[#E2E8F0] bg-white p-3.5 text-sm text-[#64748B]">
                  {selectedExam.instructions?.trim() ||
                    "1. Ensure a stable internet connection before starting.\n2. The exam must be taken in full-screen mode. Exiting full-screen 3 times will auto-submit your attempt.\n3. Tab switching, window blur, copy/paste, right-click, and developer tools are monitored and logged.\n4. Answers are auto-saved continuously to the server and local browser storage."}
                </div>
              </div>

              {/* Pre-exam Desktop & Browser Check */}
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                  <Shield className="h-4 w-4 text-[#0F2942]" />
                  Pre-Exam Desktop &amp; Browser Check
                </h3>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs",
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
                    <span>
                      Desktop Viewport ({deviceChecks.viewportWidth}px &ge; 1024px)
                    </span>
                  </div>

                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs",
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
                        ? "Desktop Browser Detected"
                        : "Mobile Browser Blocked"}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs",
                      deviceChecks.fullscreenSupported
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    <Maximize2 className="h-4 w-4 shrink-0" />
                    <span>
                      {deviceChecks.fullscreenSupported
                        ? "Full-Screen API Ready"
                        : "Full-Screen Not Supported"}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs",
                      deviceChecks.online
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                  >
                    <Wifi className="h-4 w-4 shrink-0" />
                    <span>
                      {deviceChecks.online ? "Network Connected" : "Offline"}
                    </span>
                  </div>
                </div>

                {(!deviceChecks.viewportOk || !deviceChecks.desktopUaOk) && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <MonitorX className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Mobile viewports and mobile browsers are blocked from starting exams.
                      Please open this portal on a desktop or laptop browser with width
                      at least 1024px.
                    </span>
                  </div>
                )}

                {selectedExam.security_mode === "seb" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <div className="flex items-start gap-2">
                      <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        <strong>Safe Exam Browser (SEB) Required:</strong> Download the{" "}
                        <code>.seb</code> configuration file and launch it in Safe Exam Browser
                        to start this exam.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSebConfig(selectedExam.id)}
                      disabled={downloadingSebId === selectedExam.id}
                      className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                    >
                      {downloadingSebId === selectedExam.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      Download .seb Config
                    </button>
                  </div>
                )}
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
                onClick={() => setSelectedExam(null)}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                Close
              </button>

              {getExamBucket(selectedExam) === "active" && (
                <button
                  type="button"
                  onClick={handleStartExam}
                  disabled={!canStartExam || starting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Starting...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      {selectedExam.active_attempt_id ||
                      selectedExam.my_attempt_status === "in_progress"
                        ? "Resume Exam"
                        : "Start Exam"}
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
