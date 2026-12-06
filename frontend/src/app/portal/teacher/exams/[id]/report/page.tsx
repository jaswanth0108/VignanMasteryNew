"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Edit3,
  Loader2,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface AttemptReportRow {
  id: number;
  student_id?: number;
  student_name?: string;
  student_login_id?: string;
  status: string;
  is_flagged: boolean;
  total_score: number | string;
  coding_score: number | string;
  mcq_score: number | string;
  lab_manual_marks: number | string;
  viva_marks: number | string;
  practical_marks: number | string;
  submitted_at?: string | null;
  submit_reason?: string;
}

interface QuestionBreakdownRow {
  question_id: number;
  title: string;
  question_type: string;
  max_marks: number | string;
  average_score?: number | string;
  attempts_count?: number;
  correct_count?: number;
}

interface DetectedBrowserEvent {
  id: number;
  attempt_id?: number;
  student_name?: string;
  student_login_id?: string;
  event_type: string;
  strike_number: number;
  occurred_at: string;
  details?: Record<string, unknown>;
}

interface ExamReportPayload {
  exam?: {
    id: number;
    title: string;
    exam_type: string;
    status: string;
    total_marks: number | string;
  };
  participation?: {
    total_attempts: number;
    submitted_count: number;
    auto_submitted_count?: number;
    flagged_count?: number;
    average_score?: number | string;
    highest_score?: number | string;
  };
  attempts?: AttemptReportRow[];
  per_question_breakdown?: QuestionBreakdownRow[];
  question_breakdown?: QuestionBreakdownRow[];
  detected_events?: DetectedBrowserEvent[];
  violation_events?: DetectedBrowserEvent[];
}

export default function TeacherExamReportPage() {
  const params = useParams<{ id: string }>();
  const examId = params?.id;

  const [report, setReport] = useState<ExamReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Lab marks modal
  const [editingAttempt, setEditingAttempt] = useState<AttemptReportRow | null>(null);
  const [labManual, setLabManual] = useState("0");
  const [vivaMarks, setVivaMarks] = useState("0");
  const [practicalMarks, setPracticalMarks] = useState("0");
  const [savingMarks, setSavingMarks] = useState(false);
  const [marksError, setMarksError] = useState<string | null>(null);

  const fetchReport = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiGet<ExamReportPayload>(`/api/exams/${examId}/report/`);
      setReport(data);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load exam report.");
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  function openLabMarksModal(row: AttemptReportRow) {
    setEditingAttempt(row);
    setLabManual(String(row.lab_manual_marks ?? 0));
    setVivaMarks(String(row.viva_marks ?? 0));
    setPracticalMarks(String(row.practical_marks ?? 0));
    setMarksError(null);
  }

  async function handleSaveLabMarks(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAttempt) return;
    setSavingMarks(true);
    setMarksError(null);
    try {
      await apiPatch(`/api/exams/attempts/${editingAttempt.id}/lab-marks/`, {
        lab_manual_marks: Number(labManual) || 0,
        viva_marks: Number(vivaMarks) || 0,
        practical_marks: Number(practicalMarks) || 0,
      });
      setEditingAttempt(null);
      await fetchReport();
    } catch (err) {
      setMarksError(err instanceof ApiError ? err.message : "Failed to save lab marks.");
    } finally {
      setSavingMarks(false);
    }
  }

  const attempts = report?.attempts ?? [];
  const breakdown = report?.per_question_breakdown ?? report?.question_breakdown ?? [];
  const detectedEvents = report?.detected_events ?? report?.violation_events ?? [];
  const participation = report?.participation;

  return (
    <PortalShell
      requiredRole={["TEACHER", "HOD", "PRINCIPAL", "ADMIN"]}
      title={report?.exam?.title ? `Report: ${report.exam.title}` : "Exam & Contest Report"}
      subtitle="Participation metrics, scores, per-question breakdown, lab marks, and detected browser events"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/portal/teacher/exams"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Exams
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-12 text-sm text-[#64748B]">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading exam report...
          </div>
        ) : errorMsg ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        ) : (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
                  <span>Total Attempts</span>
                  <Users className="h-4 w-4 text-[#0F2942]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#0F172A]">
                  {participation?.total_attempts ?? attempts.length}
                </div>
                <div className="mt-1 text-xs text-[#64748B]">
                  {participation?.submitted_count ?? 0} submitted
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
                  <span>Average Score</span>
                  <BarChart3 className="h-4 w-4 text-[#1E3A8A]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#0F172A]">
                  {participation?.average_score ?? "—"}
                </div>
                <div className="mt-1 text-xs text-[#64748B]">
                  Out of {report?.exam?.total_marks ?? "—"} marks
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
                  <span>Highest Score</span>
                  <Award className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#0F172A]">
                  {participation?.highest_score ?? "—"}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
                  <span>Flagged Attempts</span>
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#0F172A]">
                  {participation?.flagged_count ??
                    attempts.filter((a) => a.is_flagged).length}
                </div>
                <div className="mt-1 text-xs text-[#64748B]">
                  {detectedEvents.length} detected browser events
                </div>
              </div>
            </div>

            {/* Student Attempts & Lab Marks Table */}
            <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
              <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Student Attempts &amp; Scores
                </h2>
              </div>
              {attempts.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No student attempts recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">MCQ</th>
                        <th className="px-4 py-3">Coding</th>
                        <th className="px-4 py-3">Lab / Viva / Practical</th>
                        <th className="px-4 py-3">Total Score</th>
                        <th className="px-4 py-3 text-right">Lab Marks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {attempts.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F172A]">
                              {row.student_name || `Student #${row.student_id ?? row.id}`}
                            </div>
                            {row.student_login_id ? (
                              <div className="text-[11px] text-[#64748B]">
                                {row.student_login_id}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium capitalize text-slate-700">
                                {row.status.replace(/_/g, " ")}
                              </span>
                              {row.is_flagged ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                                  Flagged
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium">{row.mcq_score}</td>
                          <td className="px-4 py-3 font-medium">{row.coding_score}</td>
                          <td className="px-4 py-3 text-[#475569]">
                            {row.lab_manual_marks} / {row.viva_marks} / {row.practical_marks}
                          </td>
                          <td className="px-4 py-3 font-bold text-[#0F2942]">{row.total_score}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openLabMarksModal(row)}
                              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 font-medium text-[#334155] hover:bg-slate-50"
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit Lab Marks
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Per-Question Breakdown */}
            <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
              <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                <h2 className="text-sm font-bold text-[#0F172A]">Per-Question Breakdown</h2>
              </div>
              {breakdown.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No per-question analytics available yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3">Question</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Max Marks</th>
                        <th className="px-4 py-3">Avg Score</th>
                        <th className="px-4 py-3">Attempts / Correct</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {breakdown.map((q) => (
                        <tr key={q.question_id}>
                          <td className="px-4 py-3 font-semibold text-[#0F172A]">{q.title}</td>
                          <td className="px-4 py-3 uppercase text-[#64748B]">{q.question_type}</td>
                          <td className="px-4 py-3">{q.max_marks}</td>
                          <td className="px-4 py-3 font-medium">{q.average_score ?? "—"}</td>
                          <td className="px-4 py-3">
                            {q.attempts_count ?? 0} attempts
                            {typeof q.correct_count === "number"
                              ? ` (${q.correct_count} correct)`
                              : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Detected Browser Events */}
            <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <h2 className="text-sm font-bold text-[#0F172A]">Detected Browser Events</h2>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  Automated client-side event log for teacher review
                </span>
              </div>
              {detectedEvents.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No browser events detected during this assessment.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Event Type</th>
                        <th className="px-4 py-3">Strike #</th>
                        <th className="px-4 py-3">Occurred At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {detectedEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-4 py-3 font-medium text-[#0F172A]">
                            {ev.student_name || ev.student_login_id || `Attempt #${ev.attempt_id}`}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-semibold capitalize",
                                ev.event_type === "fullscreen_exit"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-amber-50 text-amber-800"
                              )}
                            >
                              {ev.event_type.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium">{ev.strike_number}</td>
                          <td className="px-4 py-3 text-[#64748B]">
                            {new Date(ev.occurred_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Edit Lab Marks Modal */}
      {editingAttempt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Lab / Viva / Practical Marks
              </h3>
              <button
                type="button"
                onClick={() => setEditingAttempt(null)}
                className="rounded p-1 text-[#64748B] hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLabMarks} className="space-y-4 p-5">
              {marksError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {marksError}
                </div>
              ) : null}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334155]">
                  Lab Manual Marks
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={labManual}
                  onChange={(e) => setLabManual(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334155]">
                  Viva Marks
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={vivaMarks}
                  onChange={(e) => setVivaMarks(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334155]">
                  Practical Marks
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={practicalMarks}
                  onChange={(e) => setPracticalMarks(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAttempt(null)}
                  className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-xs font-medium text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMarks}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                >
                  {savingMarks ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Save Marks
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </PortalShell>
  );
}
