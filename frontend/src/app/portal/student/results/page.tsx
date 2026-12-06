"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import {
  ApiError,
  apiGet,
  getApiUrl,
  getAuthToken,
} from "@/lib/api";

interface ExamResultRow {
  exam_id: number;
  exam_title: string;
  exam_type: string;
  subject_code?: string | null;
  subject_name?: string | null;
  attempt_id?: number;
  attempt_status?: string;
  total_marks: number;
  total_score: number;
  percentage: number;
  coding_score?: number;
  mcq_score?: number;
  lab_manual_marks?: number;
  viva_marks?: number;
  practical_marks?: number;
  submitted_at?: string | null;
}

interface SubjectSummaryRow {
  subject_code: string;
  subject_name: string;
  exams_count: number;
  total_score: number;
  total_marks: number;
  percentage: number;
}

interface ContestItem {
  exam_id?: number;
  exam_title?: string;
  title?: string;
  total_score?: number;
  total_marks?: number;
  percentage?: number;
  submitted_at?: string | null;
}

interface StudentSummaryResponse {
  demo_label?: string;
  college_name?: string;
  generated_at?: string;
  student: {
    id: number;
    login_id: string;
    full_name: string;
    reg_no: string;
    department_code?: string;
    department_name?: string;
    class_group_name?: string | null;
  };
  attendance?: {
    percentage?: number;
    is_demo?: boolean;
    label?: string;
  };
  overall: {
    exams_completed: number;
    total_score: number;
    total_marks: number;
    overall_percentage: number;
    coding_score?: number;
    mcq_score?: number;
    lab_manual_marks?: number;
    viva_marks?: number;
    practical_marks?: number;
  };
  results: ExamResultRow[];
  subject_summary?: SubjectSummaryRow[];
  contest_performance?: {
    contests_participated: number;
    best_score: number;
    average_score: number;
    contests?: ContestItem[];
  };
}

export default function StudentResultsPage() {
  const [summary, setSummary] = useState<StudentSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<StudentSummaryResponse>(
        "/api/reports/student/summary/"
      );
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load approved results."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function handleDownloadPdf() {
    setDownloadingPdf(true);
    setDownloadError(null);
    try {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const response = await fetch(
        getApiUrl("/api/reports/student/report-card.pdf"),
        {
          method: "GET",
          headers,
          credentials: "include",
        }
      );

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(
          text || `Failed to download report card (HTTP ${response.status})`
        );
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const regNo = summary?.student?.reg_no || "student";
      anchor.href = url;
      anchor.download = `report-card-${regNo}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Failed to download PDF report card."
      );
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Results & Report Card"
      subtitle="Approved exam scorecards, coding contest performance, and official PDF report card"
    >
      <div className="space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-[#0F2942]">
              Official Released Results Only
            </p>
            <p className="text-xs text-[#64748B]">
              Only exams with published/released results appear in your transcript
              and downloadable PDF report card.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#E2E8F0] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloadingPdf || loading}
              className="inline-flex items-center gap-2 rounded-md bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#0F2942] disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloadingPdf ? "Generating PDF..." : "Download PDF Report Card"}
            </button>
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          >
            {downloadError}
          </div>
        )}

        {loading ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
            Loading approved results...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
          >
            {error}
          </div>
        ) : summary ? (
          <>
            {/* Overall KPI Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Overall Percentage
                </p>
                <p className="mt-2 text-3xl font-bold text-[#0F2942]">
                  {summary.overall.overall_percentage}%
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {summary.overall.total_score} / {summary.overall.total_marks} total marks
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Released Exams
                </p>
                <p className="mt-2 text-3xl font-bold text-[#0F2942]">
                  {summary.overall.exams_completed}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  MCQ: {summary.overall.mcq_score ?? 0} • Coding:{" "}
                  {summary.overall.coding_score ?? 0}
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Contests Participated
                </p>
                <p className="mt-2 text-3xl font-bold text-[#1E3A8A]">
                  {summary.contest_performance?.contests_participated ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Best: {summary.contest_performance?.best_score ?? 0} • Avg:{" "}
                  {summary.contest_performance?.average_score ?? 0}
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Attendance Summary
                </p>
                <p className="mt-2 text-3xl font-bold text-[#0F2942]">
                  {summary.attendance?.percentage ?? 0}%
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {summary.attendance?.is_demo
                    ? "Demo Mode — Sample Preview"
                    : summary.attendance?.label || "Institutional"}
                </p>
              </div>
            </section>

            {/* Approved Exam Results Table */}
            <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
              <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-5 py-4">
                <FileText className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#0F2942]">
                  Approved Exam Results
                </h2>
              </div>

              {summary.results.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#64748B]">
                  No released exam results are available yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E2E8F0] text-sm">
                    <thead className="bg-[#F8FAFC]">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Exam
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Type
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Subject
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          MCQ
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Coding
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Lab / Viva
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          Total Score
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                          %
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
                      {summary.results.map((row) => {
                        const labViva =
                          (row.lab_manual_marks ?? 0) +
                          (row.viva_marks ?? 0) +
                          (row.practical_marks ?? 0);
                        return (
                          <tr key={row.exam_id} className="hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3 font-medium text-[#0F2942]">
                              {row.exam_title}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs font-semibold text-[#0F172A] ring-1 ring-[#E2E8F0]">
                                {row.exam_type}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#64748B]">
                              {row.subject_code
                                ? `${row.subject_code} — ${row.subject_name || ""}`
                                : row.subject_name || "General"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#0F172A]">
                              {row.mcq_score ?? 0}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#0F172A]">
                              {row.coding_score ?? 0}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#64748B]">
                              {labViva}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-[#0F2942]">
                              {row.total_score} / {row.total_marks}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-emerald-700">
                              {row.percentage}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Subject-wise Summary & Contest Performance */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-5 py-4">
                  <Award className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-[#0F2942]">
                    Subject-wise Summary
                  </h2>
                </div>
                {summary.subject_summary && summary.subject_summary.length > 0 ? (
                  <div className="divide-y divide-[#E2E8F0]">
                    {summary.subject_summary.map((sub) => (
                      <div
                        key={sub.subject_code}
                        className="flex items-center justify-between px-5 py-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-[#0F2942]">
                            {sub.subject_code} — {sub.subject_name}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {sub.exams_count} released exam(s)
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-bold text-[#0F172A]">
                            {sub.total_score}/{sub.total_marks}
                          </p>
                          <p className="font-mono text-xs text-emerald-700">
                            {sub.percentage}%
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="p-6 text-center text-xs text-[#64748B]">
                    No subject-wise breakdown yet.
                  </p>
                )}
              </section>

              <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
                <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-5 py-4">
                  <Trophy className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-[#0F2942]">
                    Contest Performance
                  </h2>
                </div>
                {summary.contest_performance?.contests &&
                summary.contest_performance.contests.length > 0 ? (
                  <div className="divide-y divide-[#E2E8F0]">
                    {summary.contest_performance.contests.map((c, idx) => (
                      <div
                        key={c.exam_id ?? idx}
                        className="flex items-center justify-between px-5 py-3 text-sm"
                      >
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span className="font-medium text-[#0F2942]">
                            {c.exam_title || c.title || `Contest #${idx + 1}`}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-[#0F172A]">
                          {c.total_score ?? 0}
                          {c.total_marks ? ` / ${c.total_marks}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="p-6 text-center text-xs text-[#64748B]">
                    No released coding contest results yet.
                  </p>
                )}
              </section>
            </div>
          </>
        ) : null}
      </div>
    </PortalShell>
  );
}
