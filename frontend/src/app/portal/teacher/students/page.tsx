"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Eye,
  Filter,
  Search,
  Users,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, getApiUrl, getAuthToken } from "@/lib/api";

interface StudentRow {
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

interface ClassGroupOption {
  id: number;
  name: string;
  section?: string;
}

interface StudentReportSummary {
  demo_label?: string;
  student: {
    id: number;
    full_name: string;
    reg_no: string;
    department_code?: string;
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
  };
  results: Array<{
    exam_id: number;
    exam_title: string;
    exam_type: string;
    subject_code?: string | null;
    total_score: number;
    total_marks: number;
    percentage: number;
  }>;
  contest_performance?: {
    contests_participated: number;
    best_score: number;
    average_score: number;
  };
}

export default function TeacherStudentsPage() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClassId, setSelectedClassId] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");

  const [modalStudent, setModalStudent] = useState<StudentRow | null>(null);
  const [summary, setSummary] = useState<StudentReportSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [studentsRes, classesRes] = await Promise.all([
        apiGet<StudentRow[] | { results?: StudentRow[] }>(
          "/api/academics/students/"
        ),
        apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
          "/api/academics/class-groups/"
        ).catch(() => []),
      ]);
      const studentList = Array.isArray(studentsRes)
        ? studentsRes
        : studentsRes?.results ?? [];
      const classList = Array.isArray(classesRes)
        ? classesRes
        : classesRes?.results ?? [];
      setStudents(studentList);
      setClassGroups(classList);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load assigned students."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (
        selectedClassId !== "ALL" &&
        String(s.class_group ?? "") !== selectedClassId
      ) {
        return false;
      }
      if (selectedStatus !== "ALL" && s.status !== selectedStatus) {
        return false;
      }
      if (q) {
        const hay = `${s.reg_no} ${s.full_name} ${s.email} ${s.college_email} ${s.class_group_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, searchQuery, selectedClassId, selectedStatus]);

  async function openSummaryModal(student: StudentRow) {
    setModalStudent(student);
    setSummary(null);
    setSummaryError(null);
    setSummaryLoading(true);
    try {
      const data = await apiGet<StudentReportSummary>(
        `/api/reports/student/summary/?student_id=${student.user_id}`
      );
      setSummary(data);
    } catch (err) {
      setSummaryError(
        err instanceof ApiError
          ? err.message
          : "Failed to load student report summary."
      );
    } finally {
      setSummaryLoading(false);
    }
  }

  async function handleDownloadStudentPdf(student: StudentRow) {
    setDownloadingPdf(true);
    try {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const res = await fetch(
        getApiUrl(
          `/api/reports/student/report-card.pdf?student_id=${student.user_id}`
        ),
        { method: "GET", headers, credentials: "include" }
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `report-card-${student.reg_no}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "Failed to download PDF."
      );
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <PortalShell
      requiredRole="TEACHER"
      title="My Students"
      subtitle="Search assigned class rosters and inspect individual student report summaries"
    >
      <div className="space-y-6">
        {/* Filter Bar */}
        <section className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Reg No, name, or email..."
              className="w-full rounded-md border border-[#E2E8F0] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              <select
                aria-label="Filter by class group"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              >
                <option value="ALL">All Assigned Classes</option>
                {classGroups.map((cg) => (
                  <option key={cg.id} value={String(cg.id)}>
                    {cg.name}
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Filter by status"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>
        </section>

        {/* Roster Table */}
        <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#1E3A8A]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#0F2942]">
                Assigned Students ({filteredStudents.length})
              </h2>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              Loading assigned students...
            </div>
          ) : error ? (
            <div
              role="alert"
              className="m-4 rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-900"
            >
              {error}
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No students match your current search or filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-sm">
                <thead className="bg-[#F8FAFC]">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Reg No
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Full Name
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Class / Section
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Email
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Status
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
                  {filteredStudents.map((student) => (
                    <tr key={student.id} className="hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                        {student.reg_no}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">
                        {student.full_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">
                        {student.class_group_name || "Unassigned"}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">
                        {student.college_email || student.email || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ring-1 ${
                            student.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                              : "bg-slate-100 text-slate-700 ring-slate-200"
                          }`}
                        >
                          {student.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openSummaryModal(student)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] transition-colors hover:border-[#1E3A8A] hover:bg-white"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View Summary
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Student Report Summary Modal */}
      {modalStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-summary-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
              <div>
                <h3
                  id="student-summary-modal-title"
                  className="text-base font-bold text-[#0F2942]"
                >
                  {modalStudent.full_name}
                </h3>
                <p className="font-mono text-xs text-[#64748B]">
                  {modalStudent.reg_no} •{" "}
                  {modalStudent.class_group_name || modalStudent.department_code}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close summary modal"
                onClick={() => setModalStudent(null)}
                className="rounded-md p-1.5 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {summaryLoading ? (
                <p className="py-8 text-center text-sm text-[#64748B]">
                  Loading student report summary...
                </p>
              ) : summaryError ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
                >
                  {summaryError}
                </div>
              ) : summary ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                        Overall %
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#0F2942]">
                        {summary.overall.overall_percentage}%
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                        Exams Done
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#0F2942]">
                        {summary.overall.exams_completed}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                        Contests
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#1E3A8A]">
                        {summary.contest_performance?.contests_participated ?? 0}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                        Attendance
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#0F2942]">
                        {summary.attendance?.percentage ?? 0}%
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      Released Exam Results
                    </h4>
                    {summary.results.length === 0 ? (
                      <p className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center text-xs text-[#64748B]">
                        No released exam results yet.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
                        <table className="min-w-full divide-y divide-[#E2E8F0] text-xs">
                          <thead className="bg-[#F8FAFC]">
                            <tr>
                              <th className="px-3 py-2 text-left font-semibold text-[#64748B]">
                                Exam
                              </th>
                              <th className="px-3 py-2 text-left font-semibold text-[#64748B]">
                                Type
                              </th>
                              <th className="px-3 py-2 text-right font-semibold text-[#64748B]">
                                Score
                              </th>
                              <th className="px-3 py-2 text-right font-semibold text-[#64748B]">
                                %
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0] bg-white">
                            {summary.results.map((r) => (
                              <tr key={r.exam_id}>
                                <td className="px-3 py-2 font-medium text-[#0F2942]">
                                  {r.exam_title}
                                </td>
                                <td className="px-3 py-2 font-mono text-[#64748B]">
                                  {r.exam_type}
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold text-[#0F172A]">
                                  {r.total_score} / {r.total_marks}
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                                  {r.percentage}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] px-5 py-3">
              <button
                type="button"
                onClick={() => void handleDownloadStudentPdf(modalStudent)}
                disabled={downloadingPdf || summaryLoading}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942] disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {downloadingPdf ? "Generating..." : "Download Report Card PDF"}
              </button>
              <button
                type="button"
                onClick={() => setModalStudent(null)}
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#E2E8F0]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
