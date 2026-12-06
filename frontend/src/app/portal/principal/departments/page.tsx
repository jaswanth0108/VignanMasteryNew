"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  FileCheck2,
  Loader2,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet } from "@/lib/api";

interface DepartmentItem {
  id: number;
  code: string;
  name: string;
  hod: number | null;
  hod_login_id: string | null;
  hod_name: string | null;
  student_count: number;
  teacher_count: number;
}

interface ExamItem {
  id: number;
  title: string;
  department: number | null;
  department_code: string;
  status: string;
  result_published: boolean;
}

interface TimetableVersionItem {
  id: number;
  department: number;
  department_code: string;
  department_name: string;
  class_group_name: string;
  version_number: number;
  status: string;
  entry_count: number;
  published_at: string | null;
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export default function PrincipalDepartmentsPage() {
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [timetableVersions, setTimetableVersions] = useState<TimetableVersionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deptRes, examRes, ttRes] = await Promise.all([
        apiGet<DepartmentItem[] | { results?: DepartmentItem[] }>("/api/institution/departments/"),
        apiGet<ExamItem[] | { results?: ExamItem[] }>("/api/exams/"),
        apiGet<TimetableVersionItem[] | { results?: TimetableVersionItem[] }>(
          "/api/timetable/versions/"
        ),
      ]);
      setDepartments(unwrapList(deptRes));
      setExams(unwrapList(examRes));
      setTimetableVersions(unwrapList(ttRes));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load department overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const deptStats = useMemo(() => {
    return departments.map((dept) => {
      const deptExams = exams.filter(
        (e) => e.department === dept.id || e.department_code === dept.code
      );
      const publishedExams = deptExams.filter(
        (e) => e.result_published || e.status === "released"
      ).length;
      const pendingExams = deptExams.filter(
        (e) => !e.result_published && e.status !== "released"
      ).length;

      const deptVersions = timetableVersions.filter(
        (v) => v.department === dept.id || v.department_code === dept.code
      );
      const publishedTimetables = deptVersions.filter(
        (v) => (v.status || "").toUpperCase() === "PUBLISHED"
      ).length;
      const draftTimetables = deptVersions.filter(
        (v) => (v.status || "").toUpperCase() === "DRAFT"
      ).length;

      return {
        ...dept,
        totalExams: deptExams.length,
        publishedExams,
        pendingExams,
        publishedTimetables,
        draftTimetables,
      };
    });
  }, [departments, exams, timetableVersions]);

  const filteredDepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return deptStats;
    return deptStats.filter(
      (d) =>
        d.code.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        (d.hod_name ?? "").toLowerCase().includes(q)
    );
  }, [deptStats, searchQuery]);

  const totalStudents = departments.reduce((sum, d) => sum + (d.student_count || 0), 0);
  const totalTeachers = departments.reduce((sum, d) => sum + (d.teacher_count || 0), 0);
  const totalPublishedResults = deptStats.reduce((sum, d) => sum + d.publishedExams, 0);
  const totalDraftTimetables = deptStats.reduce((sum, d) => sum + d.draftTimetables, 0);

  return (
    <PortalShell
      requiredRole="PRINCIPAL"
      title="Departments Overview"
      subtitle="Institution-wide view of all 11 departments, result publication status, and timetable monitoring"
    >
      <div className="space-y-6">
        {error && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Departments
              </p>
              <Building2 className="h-4 w-4 text-[#0F2942]" />
            </div>
            <p className="mt-1 text-2xl font-bold text-[#0F2942]">{departments.length}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Total Students / Faculty
              </p>
              <Users className="h-4 w-4 text-[#1E3A8A]" />
            </div>
            <p className="mt-1 text-2xl font-bold text-[#0F2942]">
              {totalStudents}{" "}
              <span className="text-sm font-medium text-[#64748B]">/ {totalTeachers}</span>
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Published Exam Results
              </p>
              <FileCheck2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{totalPublishedResults}</p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Draft Timetables
              </p>
              <Calendar className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1 text-2xl font-bold text-amber-700">{totalDraftTimetables}</p>
          </div>
        </div>

        {/* Search & Refresh */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search department by code, name, or HOD..."
              className="w-full rounded-md border border-[#E2E8F0] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/portal/principal/timetable"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC]"
            >
              <Calendar className="h-3.5 w-3.5" />
              Open Timetable View
            </Link>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Departments Table */}
        <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading all departments...
            </div>
          ) : filteredDepts.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              No departments found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Department Name</th>
                    <th className="px-4 py-3">HOD</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Teachers</th>
                    <th className="px-4 py-3">Result Publication</th>
                    <th className="px-4 py-3">Timetable Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredDepts.map((d) => (
                    <tr key={d.id} className="hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-[#0F2942]">
                        {d.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">{d.name}</td>
                      <td className="px-4 py-3 text-xs text-[#475569]">
                        {d.hod_name ? (
                          <span>
                            {d.hod_name}{" "}
                            <span className="font-mono text-[#64748B]">({d.hod_login_id})</span>
                          </span>
                        ) : (
                          <span className="italic text-amber-700">Not assigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F2942]">
                        {d.student_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F2942]">
                        {d.teacher_count}
                      </td>
                      <td className="px-4 py-3">
                        {d.totalExams === 0 ? (
                          <span className="text-xs text-[#64748B]">No exams yet</span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              {d.publishedExams} Published
                            </span>
                            {d.pendingExams > 0 && (
                              <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                                {d.pendingExams} Pending
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {d.publishedTimetables === 0 && d.draftTimetables === 0 ? (
                          <span className="text-[#64748B]">No versions</span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {d.publishedTimetables > 0 && (
                              <span className="inline-flex rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                                {d.publishedTimetables} Published
                              </span>
                            )}
                            {d.draftTimetables > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                {d.draftTimetables} Draft
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Timetable Conflict Monitoring Note */}
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#475569]">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-[#0F2942]">
                Timetable Conflict Guard Active
              </p>
              <p className="mt-0.5">
                Published timetable versions are automatically verified against cross-department
                teacher, room/lab, and class-group conflicts before publication. Draft versions
                above indicate schedules pending final conflict-free publication by the department
                HOD.
              </p>
            </div>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
