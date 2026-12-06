"use client";

import Link from "next/link";
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Shield,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

type ExamType =
  | "coding"
  | "mcq"
  | "c_lab"
  | "java_lab"
  | "prog_lab"
  | "combined"
  | "internal"
  | "external"
  | "timed_contest"
  | "custom";

type ExamStatus =
  | "draft"
  | "scheduled"
  | "published"
  | "paused"
  | "cancelled"
  | "closed"
  | "evaluated"
  | "released";

type SecurityMode = "standard" | "seb";

interface ExamItem {
  id: number;
  title: string;
  description: string;
  instructions: string;
  exam_type: ExamType;
  subject: number | null;
  subject_name?: string;
  department: number | null;
  department_name?: string;
  year_of_study: number | null;
  section: string;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  total_marks: number | string;
  randomize_questions: boolean;
  randomize_options: boolean;
  negative_marking: boolean;
  allowed_languages: string[];
  max_attempts: number;
  security_mode: SecurityMode;
  leaderboard_visible: boolean;
  result_published: boolean;
  status: ExamStatus;
  question_count?: number;
}

interface SubjectItem {
  id: number;
  name: string;
  code: string;
}

interface DepartmentItem {
  id: number;
  name: string;
  code: string;
}

interface QuestionSummary {
  id: number;
  title: string;
  question_type: "coding" | "mcq_single" | "mcq_multi";
  difficulty: string;
  marks: number | string;
  topic: string;
  status: string;
}

interface SelectedQuestion {
  question: QuestionSummary;
  order: number;
  marks_override: string;
  section_type: "mcq" | "coding";
}

function normalizeList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.results)) return data.results;
  return [];
}

const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  coding: "Coding Exam",
  mcq: "MCQ Exam",
  c_lab: "C Programming Lab",
  java_lab: "Java Programming Lab",
  prog_lab: "Programming Lab",
  combined: "Combined (MCQ + Coding)",
  internal: "Internal Exam",
  external: "External Exam",
  timed_contest: "Timed Coding Contest",
  custom: "Custom Assessment",
};

const STATUS_BADGE: Record<ExamStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  scheduled: "bg-indigo-50 text-indigo-700 border-indigo-200",
  published: "bg-emerald-50 text-emerald-700 border-emerald-200",
  paused: "bg-amber-50 text-amber-800 border-amber-200",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
  closed: "bg-slate-200 text-slate-800 border-slate-300",
  evaluated: "bg-blue-50 text-blue-700 border-blue-200",
  released: "bg-teal-50 text-teal-800 border-teal-200",
};

function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function TeacherExamsPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [bankQuestions, setBankQuestions] = useState<QuestionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Wizard modal
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [creating, setCreating] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);

  // Wizard fields
  const [title, setTitle] = useState("");
  const [examType, setExamType] = useState<ExamType>("combined");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState(
    "Do not exit fullscreen or switch tabs. All browser events are logged."
  );
  const [subjectId, setSubjectId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState("");
  const [section, setSection] = useState("");

  const [startAt, setStartAt] = useState(() => toLocalDatetimeInput(new Date()));
  const [endAt, setEndAt] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 2 * 60 * 60 * 1000))
  );
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [securityMode, setSecurityMode] = useState<SecurityMode>("standard");
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(false);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [leaderboardVisible, setLeaderboardVisible] = useState(true);
  const [allowedLanguages, setAllowedLanguages] = useState<string[]>([
    "c",
    "cpp",
    "java",
    "python",
  ]);

  const [qSearch, setQSearch] = useState("");
  const [selectedQuestions, setSelectedQuestions] = useState<SelectedQuestion[]>([]);

  const fetchExams = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiGet<ExamItem[] | { results: ExamItem[] }>("/api/exams/");
      setExams(normalizeList(data));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load exams.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCatalogs = useCallback(async () => {
    try {
      const [subjRes, deptRes, qRes] = await Promise.all([
        apiGet<SubjectItem[] | { results: SubjectItem[] }>("/api/academics/subjects/"),
        apiGet<DepartmentItem[] | { results: DepartmentItem[] }>("/api/institution/departments/"),
        apiGet<QuestionSummary[] | { results: QuestionSummary[] }>(
          "/api/questionbank/questions/?status=published"
        ),
      ]);
      setSubjects(normalizeList(subjRes));
      setDepartments(normalizeList(deptRes));
      setBankQuestions(normalizeList(qRes));
    } catch {
      // Non-fatal if any catalog is empty
    }
  }, []);

  useEffect(() => {
    fetchExams();
    fetchCatalogs();
  }, [fetchExams, fetchCatalogs]);

  const filteredExams = useMemo(() => {
    return exams.filter((ex) => {
      if (filterType && ex.exam_type !== filterType) return false;
      if (filterStatus && ex.status !== filterStatus) return false;
      if (search.trim()) {
        const term = search.trim().toLowerCase();
        if (!ex.title.toLowerCase().includes(term)) return false;
      }
      return true;
    });
  }, [exams, filterType, filterStatus, search]);

  const filteredBankQuestions = useMemo(() => {
    return bankQuestions.filter((q) => {
      if (!qSearch.trim()) return true;
      const term = qSearch.trim().toLowerCase();
      return (
        q.title.toLowerCase().includes(term) ||
        (q.topic && q.topic.toLowerCase().includes(term))
      );
    });
  }, [bankQuestions, qSearch]);

  const computedTotalMarks = useMemo(() => {
    return selectedQuestions.reduce((sum, item) => {
      const val = item.marks_override ? Number(item.marks_override) : Number(item.question.marks);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);
  }, [selectedQuestions]);

  function openWizard() {
    setStep(1);
    setWizardError(null);
    setTitle("");
    setExamType("combined");
    setDescription("");
    setSelectedQuestions([]);
    setWizardOpen(true);
  }

  function toggleQuestion(q: QuestionSummary) {
    setSelectedQuestions((prev) => {
      const exists = prev.some((item) => item.question.id === q.id);
      if (exists) {
        return prev
          .filter((item) => item.question.id !== q.id)
          .map((item, idx) => ({ ...item, order: idx + 1 }));
      }
      return [
        ...prev,
        {
          question: q,
          order: prev.length + 1,
          marks_override: "",
          section_type: q.question_type === "coding" ? "coding" : "mcq",
        },
      ];
    });
  }

  function toggleLang(lang: string) {
    setAllowedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  }

  async function handleLifecycleAction(
    examId: number,
    action: "publish" | "pause" | "close" | "evaluate" | "release-results"
  ) {
    setActionLoadingId(examId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiPost(`/api/exams/${examId}/${action}/`);
      setSuccessMsg(`Exam #${examId} action "${action.replace("-", " ")}" completed.`);
      await fetchExams();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : `Failed to ${action} exam.`);
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleCreateExam() {
    setWizardError(null);
    if (!title.trim()) {
      setWizardError("Exam title is required.");
      setStep(1);
      return;
    }

    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        instructions: instructions.trim(),
        exam_type: examType,
        subject: subjectId ? Number(subjectId) : null,
        department: departmentId ? Number(departmentId) : null,
        year_of_study: yearOfStudy ? Number(yearOfStudy) : null,
        section: section.trim(),
        start_at: new Date(startAt).toISOString(),
        end_at: new Date(endAt).toISOString(),
        duration_minutes: Number(durationMinutes) || 60,
        total_marks: computedTotalMarks,
        randomize_questions: randomizeQuestions,
        randomize_options: randomizeOptions,
        negative_marking: negativeMarking,
        allowed_languages: allowedLanguages.length ? allowedLanguages : ["python"],
        max_attempts: Number(maxAttempts) || 1,
        security_mode: securityMode,
        leaderboard_visible: leaderboardVisible,
        questions: selectedQuestions.map((sq, idx) => ({
          question_id: sq.question.id,
          question: sq.question.id,
          order: idx + 1,
          marks_override: sq.marks_override ? Number(sq.marks_override) : null,
          section_type: sq.section_type,
        })),
      };

      if (examType === "combined" || examType === "timed_contest") {
        payload.sections = [
          { name: "Section A: MCQ", section_type: "mcq", order: 1 },
          { name: "Section B: Coding", section_type: "coding", order: 2 },
        ];
      }

      await apiPost("/api/exams/", payload);
      setWizardOpen(false);
      setSuccessMsg("Exam created successfully as Draft. Click Publish when ready.");
      await fetchExams();
    } catch (err) {
      setWizardError(err instanceof ApiError ? err.message : "Failed to create exam.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <PortalShell
      requiredRole={["TEACHER", "HOD", "ADMIN"]}
      title="Exams & Contests Management"
      subtitle="Create assessments, configure security & rules, manage lifecycle states, and review reports"
    >
      <div className="space-y-6">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exams..."
                className="w-full rounded-lg border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
            >
              <option value="">All Exam Types</option>
              {Object.entries(EXAM_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="paused">Paused</option>
              <option value="closed">Closed</option>
              <option value="evaluated">Evaluated</option>
              <option value="released">Results Released</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openWizard}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1E3A8A]"
          >
            <Plus className="h-4 w-4" />
            Create Exam Wizard
          </button>
        </div>

        {errorMsg ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        ) : null}

        {successMsg ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {successMsg}
          </div>
        ) : null}

        {/* Exams List */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-12 text-sm text-[#64748B]">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading exams...
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-12 text-center text-sm text-[#64748B]">
            <FileText className="h-8 w-8 text-slate-400" />
            <p>No exams found. Click &quot;Create Exam Wizard&quot; to set up your first assessment.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredExams.map((exam) => {
              const busy = actionLoadingId === exam.id;
              return (
                <div
                  key={exam.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm lg:flex-row lg:items-center"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#0F172A]">{exam.title}</h3>
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize",
                          STATUS_BADGE[exam.status]
                        )}
                      >
                        {exam.status.replace(/_/g, " ")}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#334155]">
                        {EXAM_TYPE_LABELS[exam.exam_type] ?? exam.exam_type}
                      </span>
                      {exam.security_mode === "seb" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          <Shield className="h-3 w-3" /> SEB
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(exam.start_at).toLocaleString()} —{" "}
                        {new Date(exam.end_at).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {exam.duration_minutes} mins
                      </span>
                      <span>Total Marks: {exam.total_marks}</span>
                      {exam.subject_name ? <span>Subject: {exam.subject_name}</span> : null}
                    </div>
                  </div>

                  {/* Lifecycle Buttons + Report Link */}
                  <div className="flex flex-wrap items-center gap-2">
                    {(exam.status === "draft" || exam.status === "scheduled" || exam.status === "paused") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleLifecycleAction(exam.id, "publish")}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Publish
                      </button>
                    )}

                    {exam.status === "published" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleLifecycleAction(exam.id, "pause")}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}

                    {(exam.status === "published" || exam.status === "paused") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleLifecycleAction(exam.id, "close")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Close
                      </button>
                    )}

                    {(exam.status === "closed" || exam.status === "published") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleLifecycleAction(exam.id, "evaluate")}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Evaluate
                      </button>
                    )}

                    {exam.status === "evaluated" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleLifecycleAction(exam.id, "release-results")}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Release Results
                      </button>
                    )}

                    <Link
                      href={`/portal/teacher/exams/${exam.id}/report`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Report
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Exam Creation Wizard Modal */}
      {wizardOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F172A]">Exam Creation Wizard</h2>
                <p className="text-xs text-[#64748B]">Step {step} of 4</p>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="rounded-lg p-1 text-[#64748B] hover:bg-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Stepper */}
            <div className="grid grid-cols-4 border-b border-[#E2E8F0] bg-white text-center text-xs font-semibold">
              {[
                { num: 1, label: "1. Basic & Type" },
                { num: 2, label: "2. Schedule & Rules" },
                { num: 3, label: "3. Select Questions" },
                { num: 4, label: "4. Review & Create" },
              ].map((s) => (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => setStep(s.num as 1 | 2 | 3 | 4)}
                  className={cn(
                    "border-b-2 py-2.5 transition",
                    step === s.num
                      ? "border-[#0F2942] text-[#0F2942]"
                      : "border-transparent text-[#64748B]"
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {wizardError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                  {wizardError}
                </div>
              ) : null}

              {step === 1 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Exam / Contest Title *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Mid-1 Data Structures Combined Assessment"
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Exam Type
                    </label>
                    <select
                      value={examType}
                      onChange={(e) => setExamType(e.target.value as ExamType)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                    >
                      {Object.entries(EXAM_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Subject
                    </label>
                    <select
                      value={subjectId}
                      onChange={(e) => setSubjectId(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                    >
                      <option value="">All / General</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Department
                    </label>
                    <select
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                    >
                      <option value="">All Departments</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Year of Study
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="4"
                        value={yearOfStudy}
                        onChange={(e) => setYearOfStudy(e.target.value)}
                        placeholder="e.g., 2"
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Section
                      </label>
                      <input
                        type="text"
                        value={section}
                        onChange={(e) => setSection(e.target.value)}
                        placeholder="e.g., A"
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Student Instructions
                    </label>
                    <textarea
                      rows={2}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm"
                    />
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Start Window
                      </label>
                      <input
                        type="datetime-local"
                        value={startAt}
                        onChange={(e) => setStartAt(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        End Window
                      </label>
                      <input
                        type="datetime-local"
                        value={endAt}
                        onChange={(e) => setEndAt(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Duration (minutes)
                      </label>
                      <input
                        type="number"
                        min="5"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Security Mode
                      </label>
                      <select
                        value={securityMode}
                        onChange={(e) => setSecurityMode(e.target.value as SecurityMode)}
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="standard">Standard Browser Guard (3-Strike Fullscreen)</option>
                        <option value="seb">Safe Exam Browser (SEB)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Max Attempts
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                      Allowed Coding Languages
                    </label>
                    <div className="flex flex-wrap gap-3">
                      {["c", "cpp", "java", "python"].map((lang) => (
                        <label key={lang} className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <input
                            type="checkbox"
                            checked={allowedLanguages.includes(lang)}
                            onChange={() => toggleLang(lang)}
                          />
                          {lang.toUpperCase()}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={randomizeQuestions}
                        onChange={(e) => setRandomizeQuestions(e.target.checked)}
                      />
                      Randomize Question Order per Student
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={randomizeOptions}
                        onChange={(e) => setRandomizeOptions(e.target.checked)}
                      />
                      Randomize MCQ Options
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={negativeMarking}
                        onChange={(e) => setNegativeMarking(e.target.checked)}
                      />
                      Enable Negative Marking on MCQs
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={leaderboardVisible}
                        onChange={(e) => setLeaderboardVisible(e.target.checked)}
                      />
                      Show Leaderboard After Contest Ends
                    </label>
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative min-w-[220px] flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                      <input
                        type="text"
                        value={qSearch}
                        onChange={(e) => setQSearch(e.target.value)}
                        placeholder="Filter published questions..."
                        className="w-full rounded-lg border border-[#CBD5E1] py-1.5 pl-9 pr-3 text-sm"
                      />
                    </div>
                    <div className="text-xs font-semibold text-[#0F2942]">
                      Selected: {selectedQuestions.length} questions ({computedTotalMarks} marks)
                    </div>
                  </div>

                  <div className="max-h-72 divide-y divide-[#E2E8F0] overflow-y-auto rounded-xl border border-[#E2E8F0]">
                    {filteredBankQuestions.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#64748B]">
                        No published questions found in Question Bank.
                      </div>
                    ) : (
                      filteredBankQuestions.map((q) => {
                        const sel = selectedQuestions.find((s) => s.question.id === q.id);
                        return (
                          <div
                            key={q.id}
                            className={cn(
                              "flex flex-wrap items-center justify-between gap-2 px-4 py-2.5",
                              sel && "bg-blue-50/50"
                            )}
                          >
                            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                              <input
                                type="checkbox"
                                checked={Boolean(sel)}
                                onChange={() => toggleQuestion(q)}
                              />
                              <span className="font-medium text-[#0F172A]">{q.title}</span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-[#475569]">
                                {q.question_type}
                              </span>
                              <span className="text-xs text-[#64748B]">({q.marks}m)</span>
                            </label>

                            {sel ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  placeholder="Marks override"
                                  value={sel.marks_override}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedQuestions((prev) =>
                                      prev.map((item) =>
                                        item.question.id === q.id
                                          ? { ...item, marks_override: val }
                                          : item
                                      )
                                    );
                                  }}
                                  className="w-28 rounded border border-[#CBD5E1] px-2 py-1 text-xs"
                                />
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}

              {step === 4 ? (
                <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-sm">
                  <h3 className="font-bold text-[#0F172A]">Review Exam Configuration</h3>
                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-[#64748B]">Title</dt>
                      <dd className="font-semibold text-[#0F172A]">{title || "(Untitled)"}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#64748B]">Type</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {EXAM_TYPE_LABELS[examType]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#64748B]">Duration &amp; Marks</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {durationMinutes} mins • {computedTotalMarks} total marks
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#64748B]">Security &amp; Rules</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {securityMode.toUpperCase()} •{" "}
                        {negativeMarking ? "Negative Marking On" : "No Negative Marking"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-[#64748B]">Selected Questions</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {selectedQuestions.length} question(s)
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#334155] disabled:opacity-50"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={creating}
                  onClick={handleCreateExam}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Create Exam
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </PortalShell>
  );
}
