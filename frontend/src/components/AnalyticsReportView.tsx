"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, apiGet, getApiUrl, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ExamListItem {
  id: number;
  title: string;
  exam_type: string;
  status: string;
  result_published: boolean;
  department_code?: string;
  subject_code?: string;
  subject_name?: string;
  total_marks: number;
}

interface ClassGroupOption {
  id: number;
  name: string;
  department_code?: string;
}

interface PerQuestionMetric {
  question_id: number;
  title: string;
  question_type: string;
  max_marks: number;
  answered_count: number;
  unanswered_count: number;
  avg_score: number;
  max_score: number;
}

interface RankingRow {
  rank: number;
  attempt_id: number;
  student_id: number;
  reg_no: string;
  student_name: string;
  class_group_name: string | null;
  section: string | null;
  status: string;
  total_score: number;
  coding_score: number;
  mcq_score: number;
  lab_manual_marks: number;
  viva_marks: number;
  practical_marks: number;
  completion_minutes: number | null;
  violations_count: number;
  is_flagged: boolean;
}

interface ClassComparisonRow {
  class_group_id: number | null;
  class_group_name: string;
  section: string | null;
  students_count: number;
  avg_score: number;
  max_score: number;
  min_score: number;
}

interface ExamAnalyticsResponse {
  demo_label?: string;
  generated_at?: string;
  exam: {
    id: number;
    title: string;
    exam_type: string;
    status: string;
    result_published: boolean;
    total_marks: number;
    department_code?: string;
    department_name?: string;
    subject_code?: string;
    subject_name?: string;
  };
  participation: {
    eligible_students: number;
    total_attempts: number;
    completed_attempts: number;
    in_progress_attempts: number;
    flagged_attempts: number;
  };
  score_summary: {
    total_marks: number;
    total_score_sum: number;
    avg_score: number;
    max_score: number;
    min_score: number;
    pass_count: number;
    pass_rate: number;
  };
  per_question: PerQuestionMetric[];
  test_cases_summary: {
    total_submissions: number;
    accepted_submissions: number;
    total_test_cases: number;
    passed_test_cases: number;
    pass_rate: number;
  };
  mcq_accuracy: {
    total_responses: number;
    correct_responses: number;
    accuracy_percentage: number;
  };
  completion_time: {
    avg_minutes: number | null;
    min_minutes: number | null;
    max_minutes: number | null;
  };
  violations: {
    total_violations: number;
    flagged_attempts: number;
    by_type: Record<string, number> | Array<{ event_type: string; count: number }>;
  };
  rankings: RankingRow[];
  class_comparison: ClassComparisonRow[];
}

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

const PIE_COLORS = ["#0F2942", "#CBD5E1"];

export function AnalyticsReportView() {
  const [exams, setExams] = useState<ExamListItem[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");

  // Filters
  const [classGroupId, setClassGroupId] = useState<string>("");
  const [sectionFilter, setSectionFilter] = useState<string>("");
  const [minScore, setMinScore] = useState<string>("");
  const [maxScore, setMaxScore] = useState<string>("");

  const [analytics, setAnalytics] = useState<ExamAnalyticsResponse | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildFilterQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (classGroupId) params.set("class_group_id", classGroupId);
    if (sectionFilter.trim()) params.set("section", sectionFilter.trim());
    if (minScore.trim()) params.set("min_score", minScore.trim());
    if (maxScore.trim()) params.set("max_score", maxScore.trim());
    return params;
  }, [classGroupId, sectionFilter, minScore, maxScore]);

  const loadAnalytics = useCallback(
    async (examId: string) => {
      if (!examId) {
        setAnalytics(null);
        return;
      }
      setLoadingAnalytics(true);
      setError(null);
      try {
        const params = buildFilterQuery();
        const qs = params.toString();
        const url = `/api/reports/exams/${examId}/analytics/${qs ? `?${qs}` : ""}`;
        const data = await apiGet<ExamAnalyticsResponse>(url);
        setAnalytics(data);
      } catch (err) {
        setAnalytics(null);
        setError(err instanceof ApiError ? err.message : "Failed to load exam analytics.");
      } finally {
        setLoadingAnalytics(false);
      }
    },
    [buildFilterQuery]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingInit(true);
      setError(null);
      try {
        const [examsRes, classesRes] = await Promise.all([
          apiGet<ExamListItem[] | { results?: ExamListItem[] }>("/api/exams/"),
          apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
            "/api/academics/class-groups/"
          ),
        ]);
        if (!active) return;
        const examList = unwrapList(examsRes);
        setExams(examList);
        setClassGroups(unwrapList(classesRes));
        if (examList.length > 0) {
          const preferred =
            examList.find((e) => e.result_published || e.status === "released") ?? examList[0];
          setSelectedExamId(String(preferred.id));
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : "Failed to load exams list.");
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedExamId) {
      void loadAnalytics(selectedExamId);
    }
  }, [selectedExamId, loadAnalytics]);

  const handleExport = async (format: "pdf" | "xlsx") => {
    if (!selectedExamId) return;
    setExportingFormat(format);
    setError(null);
    try {
      const params = buildFilterQuery();
      params.set("format", format);
      const url = getApiUrl(`/api/reports/exams/${selectedExamId}/export/?${params.toString()}`);
      const token = getAuthToken();
      const response = await fetch(url, {
        method: "GET",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Export failed with status ${response.status}`);
      }
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `exam-${selectedExamId}-report.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()} report.`);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleResetFilters = () => {
    setClassGroupId("");
    setSectionFilter("");
    setMinScore("");
    setMaxScore("");
  };

  const perQuestionChartData = useMemo(() => {
    if (!analytics?.per_question) return [];
    return analytics.per_question.map((q, idx) => ({
      name: q.title.length > 18 ? `Q${idx + 1}: ${q.title.slice(0, 18)}…` : `Q${idx + 1}: ${q.title}`,
      avgScore: Number(q.avg_score ?? 0),
      maxMarks: Number(q.max_marks ?? 0),
      unanswered: q.unanswered_count,
    }));
  }, [analytics]);

  const mcqPieData = useMemo(() => {
    const total = analytics?.mcq_accuracy?.total_responses ?? 0;
    const correct = analytics?.mcq_accuracy?.correct_responses ?? 0;
    if (total === 0) return [];
    return [
      { name: "Correct", value: correct },
      { name: "Incorrect", value: Math.max(0, total - correct) },
    ];
  }, [analytics]);

  const violationTypesList = useMemo(() => {
    const raw = analytics?.violations?.by_type;
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map((item) => ({ type: item.event_type, count: item.count }));
    }
    return Object.entries(raw).map(([type, count]) => ({ type, count }));
  }, [analytics]);

  const flaggedRankings = useMemo(() => {
    if (!analytics?.rankings) return [];
    return analytics.rankings.filter((r) => r.is_flagged || r.violations_count > 0);
  }, [analytics]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Selector & Export Toolbar */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Select Exam / Coding Contest
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              disabled={loadingInit || exams.length === 0}
              className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            >
              {exams.length === 0 ? (
                <option value="">No exams or contests available</option>
              ) : (
                exams.map((exam) => (
                  <option key={exam.id} value={String(exam.id)}>
                    {exam.title} ({exam.exam_type} • {exam.department_code || "All"} •{" "}
                    {exam.result_published || exam.status === "released" ? "Released" : exam.status})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!selectedExamId || loadingAnalytics}
              onClick={() => void loadAnalytics(selectedExamId)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loadingAnalytics && "animate-spin")} />
              Refresh
            </button>
            <button
              type="button"
              disabled={!selectedExamId || exportingFormat !== null}
              onClick={() => void handleExport("pdf")}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
            >
              {exportingFormat === "pdf" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export PDF
            </button>
            <button
              type="button"
              disabled={!selectedExamId || exportingFormat !== null}
              onClick={() => void handleExport("xlsx")}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {exportingFormat === "xlsx" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-[#64748B]">
              Class Group
            </label>
            <select
              value={classGroupId}
              onChange={(e) => setClassGroupId(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            >
              <option value="">All Classes</option>
              {classGroups.map((cg) => (
                <option key={cg.id} value={String(cg.id)}>
                  {cg.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-[#64748B]">
              Section
            </label>
            <input
              type="text"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              placeholder="e.g. A"
              className="mt-1 w-full rounded-md border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-[#64748B]">
              Min Score
            </label>
            <input
              type="number"
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-md border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-[#64748B]">
              Max Score
            </label>
            <input
              type="number"
              value={maxScore}
              onChange={(e) => setMaxScore(e.target.value)}
              placeholder="100"
              className="mt-1 w-full rounded-md border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void loadAnalytics(selectedExamId)}
              disabled={!selectedExamId || loadingAnalytics}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942] disabled:opacity-50"
            >
              <Filter className="h-3.5 w-3.5" />
              Apply
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {loadingInit || loadingAnalytics ? (
        <div className="flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white py-16 text-sm text-[#64748B]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading exam analytics...
        </div>
      ) : !analytics ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white py-12 text-center text-sm text-[#64748B]">
          Select an exam or contest above to view analytics and export reports.
        </div>
      ) : (
        <>
          {/* Demo Banner if present */}
          {analytics.demo_label && (
            <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
              <span className="font-semibold">{analytics.demo_label}</span>
              <span>
                Exam: <strong>{analytics.exam.title}</strong> ({analytics.exam.subject_code || "—"})
              </span>
            </div>
          )}

          {/* Participation & Score KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Participation
                </p>
                <Users className="h-4 w-4 text-[#0F2942]" />
              </div>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {analytics.participation.completed_attempts}{" "}
                <span className="text-sm font-medium text-[#64748B]">
                  / {analytics.participation.eligible_students}
                </span>
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {analytics.participation.total_attempts} total attempts •{" "}
                {analytics.participation.in_progress_attempts} in progress
              </p>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Average Score
                </p>
                <BarChart3 className="h-4 w-4 text-[#1E3A8A]" />
              </div>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {analytics.score_summary.avg_score.toFixed(1)}{" "}
                <span className="text-sm font-medium text-[#64748B]">
                  / {analytics.score_summary.total_marks}
                </span>
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Max: {analytics.score_summary.max_score} • Min: {analytics.score_summary.min_score}
              </p>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Pass Rate &amp; MCQ Accuracy
                </p>
                <Award className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {analytics.score_summary.pass_rate.toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {analytics.score_summary.pass_count} passed • MCQ Accuracy:{" "}
                {analytics.mcq_accuracy.accuracy_percentage.toFixed(1)}%
              </p>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Completion &amp; Violations
                </p>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {analytics.completion_time.avg_minutes !== null
                  ? `${analytics.completion_time.avg_minutes.toFixed(1)} min`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Violations: {analytics.violations.total_violations} • Flagged:{" "}
                {analytics.violations.flagged_attempts}
              </p>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Per-Question Marks Bar Chart */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm lg:col-span-2">
              <h3 className="text-sm font-bold text-[#0F2942]">
                Per-Question Average Marks vs Max Marks
              </h3>
              <div className="mt-4 h-72 w-full">
                {perQuestionChartData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                    No question-level data available.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={perQuestionChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="avgScore" name="Avg Score" fill="#0F2942" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="maxMarks" name="Max Marks" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* MCQ Accuracy Pie Chart */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-[#0F2942]">MCQ Accuracy</h3>
              <p className="text-xs text-[#64748B]">
                {analytics.mcq_accuracy.correct_responses} / {analytics.mcq_accuracy.total_responses}{" "}
                correct responses ({analytics.mcq_accuracy.accuracy_percentage.toFixed(1)}%)
              </p>
              <div className="mt-4 h-64 w-full">
                {mcqPieData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                    No MCQ responses recorded.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={mcqPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={80}
                        paddingAngle={2}
                      >
                        {mcqPieData.map((entry, index) => (
                          <Cell
                            key={entry.name}
                            fill={PIE_COLORS[index % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Class Comparison Bar Chart */}
          {analytics.class_comparison.length > 0 && (
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-[#0F2942]">Class Comparison</h3>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.class_comparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="class_group_name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="avg_score" name="Avg Score" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="max_score" name="Max Score" fill="#0F766E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="min_score" name="Min Score" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Unanswered Question Analysis Table */}
          <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F2942]">
                <FileText className="h-4 w-4" />
                Per-Question &amp; Unanswered Question Analysis
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Question</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Max Marks</th>
                    <th className="px-4 py-3 text-right">Answered</th>
                    <th className="px-4 py-3 text-right">Unanswered</th>
                    <th className="px-4 py-3 text-right">Avg Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {analytics.per_question.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-xs text-[#64748B]">
                        No question breakdown available.
                      </td>
                    </tr>
                  ) : (
                    analytics.per_question.map((q) => (
                      <tr key={q.question_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-medium text-[#0F172A]">{q.title}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#64748B]">
                          {q.question_type}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{q.max_marks}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700">
                          {q.answered_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {q.unanswered_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F2942]">
                          {q.avg_score.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detected Violations Table */}
          <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F2942]">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Detected Violations &amp; Flagged Attempts
              </h3>
              <div className="flex flex-wrap gap-2">
                {violationTypesList.map((v) => (
                  <span
                    key={v.type}
                    className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                  >
                    {v.type}: {v.count}
                  </span>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Reg No</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3 text-right">Violations</th>
                    <th className="px-4 py-3">Flag Status</th>
                    <th className="px-4 py-3 text-right">Total Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {flaggedRankings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-xs text-emerald-700">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <CheckCircle2 className="h-4 w-4" />
                          No violations or flagged attempts detected for the selected filters.
                        </span>
                      </td>
                    </tr>
                  ) : (
                    flaggedRankings.map((r) => (
                      <tr key={r.attempt_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                          {r.reg_no}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#0F172A]">{r.student_name}</td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">
                          {r.class_group_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-red-700">
                          {r.violations_count}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold",
                              r.is_flagged
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-800"
                            )}
                          >
                            {r.is_flagged ? "Flagged" : "Warning"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{r.total_score}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Student Rankings Table */}
          <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm">
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
              <h3 className="text-sm font-bold text-[#0F2942]">Student Rankings</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Reg No</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3 text-right">MCQ</th>
                    <th className="px-4 py-3 text-right">Coding</th>
                    <th className="px-4 py-3 text-right">Total Score</th>
                    <th className="px-4 py-3 text-right">Time (min)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {analytics.rankings.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-xs text-[#64748B]">
                        No attempts match the current filters.
                      </td>
                    </tr>
                  ) : (
                    analytics.rankings.map((r) => (
                      <tr key={r.attempt_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono font-bold text-[#0F2942]">#{r.rank}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#0F2942]">{r.reg_no}</td>
                        <td className="px-4 py-3 font-medium text-[#0F172A]">{r.student_name}</td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">
                          {r.class_group_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{r.mcq_score}</td>
                        <td className="px-4 py-3 text-right font-mono">{r.coding_score}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-[#0F2942]">
                          {r.total_score}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[#64748B]">
                          {r.completion_minutes !== null ? r.completion_minutes.toFixed(1) : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
