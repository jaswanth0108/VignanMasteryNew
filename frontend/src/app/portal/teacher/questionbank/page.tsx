"use client";

import Link from "next/link";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Code2,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

type QuestionType = "coding" | "mcq_single" | "mcq_multi";
type Difficulty = "easy" | "medium" | "hard";
type QuestionStatus = "draft" | "pending_approval" | "published" | "archived";

interface SubjectItem {
  id: number;
  name: string;
  code: string;
}

interface TestCaseItem {
  id?: number;
  input_data: string;
  expected_output: string;
  is_hidden: boolean;
  weight: number;
  order: number;
}

interface SampleIOItem {
  input: string;
  output: string;
  explanation?: string;
}

interface CodingDetail {
  statement: string;
  explanation: string;
  io_format: string;
  constraints: string;
  sample_io: SampleIOItem[];
  hints: string;
  allowed_languages: string[];
  time_limit_ms: number;
  memory_limit_kb: number;
  max_attempts: number;
}

interface McqOption {
  id: string;
  text: string;
}

interface McqDetail {
  statement: string;
  options: McqOption[];
  correct_answers: string[];
  explanation: string;
}

interface QuestionItem {
  id: number;
  title: string;
  question_type: QuestionType;
  subject: number | null;
  subject_name?: string;
  subject_code?: string;
  topic: string;
  difficulty: Difficulty;
  marks: number | string;
  negative_marks: number | string;
  status: QuestionStatus;
  version: number;
  created_at: string;
  coding_detail?: CodingDetail | null;
  mcq_detail?: McqDetail | null;
  test_cases?: TestCaseItem[];
}

function normalizeList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.results)) return data.results;
  return [];
}

const DEFAULT_MCQ_OPTIONS: McqOption[] = [
  { id: "A", text: "" },
  { id: "B", text: "" },
  { id: "C", text: "" },
  { id: "D", text: "" },
];

const DIFFICULTY_BADGE: Record<Difficulty, string> = {
  easy: "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  hard: "bg-rose-50 text-rose-700 border-rose-200",
};

const STATUS_BADGE: Record<QuestionStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  pending_approval: "bg-amber-50 text-amber-800 border-amber-200",
  published: "bg-emerald-50 text-emerald-700 border-emerald-200",
  archived: "bg-slate-200 text-slate-600 border-slate-300",
};

export default function TeacherQuestionBankPage() {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("");
  const [filterSubject, setFilterSubject] = useState<string>("");
  const [filterDifficulty, setFilterDifficulty] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState("");
  const [questionType, setQuestionType] = useState<QuestionType>("coding");
  const [subjectId, setSubjectId] = useState<string>("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [marks, setMarks] = useState<string>("10");
  const [negativeMarks, setNegativeMarks] = useState<string>("0");
  const [status, setStatus] = useState<QuestionStatus>("published");

  // Coding fields
  const [codingStatement, setCodingStatement] = useState("");
  const [codingExplanation, setCodingExplanation] = useState("");
  const [ioFormat, setIoFormat] = useState("");
  const [constraints, setConstraints] = useState("");
  const [hints, setHints] = useState("");
  const [allowedLanguages, setAllowedLanguages] = useState<string[]>(["c", "cpp", "java", "python"]);
  const [timeLimitMs, setTimeLimitMs] = useState<string>("2000");
  const [memoryLimitKb, setMemoryLimitKb] = useState<string>("262144");
  const [maxAttempts, setMaxAttempts] = useState<string>("10");
  const [sampleIo, setSampleIo] = useState<SampleIOItem[]>([{ input: "", output: "", explanation: "" }]);
  const [testCases, setTestCases] = useState<TestCaseItem[]>([
    { input_data: "", expected_output: "", is_hidden: false, weight: 1, order: 0 },
  ]);

  // MCQ fields
  const [mcqStatement, setMcqStatement] = useState("");
  const [mcqOptions, setMcqOptions] = useState<McqOption[]>(DEFAULT_MCQ_OPTIONS);
  const [correctAnswers, setCorrectAnswers] = useState<string[]>(["A"]);
  const [mcqExplanation, setMcqExplanation] = useState("");

  const fetchSubjects = useCallback(async () => {
    try {
      const data = await apiGet<SubjectItem[] | { results: SubjectItem[] }>("/api/academics/subjects/");
      setSubjects(normalizeList(data));
    } catch {
      // Non-fatal if subjects endpoint is empty
    }
  }, []);

  const fetchQuestions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (filterType) params.set("question_type", filterType);
      if (filterSubject) params.set("subject", filterSubject);
      if (filterDifficulty) params.set("difficulty", filterDifficulty);
      if (filterStatus) params.set("status", filterStatus);

      const query = params.toString();
      const url = `/api/questionbank/questions/${query ? `?${query}` : ""}`;
      const data = await apiGet<QuestionItem[] | { results: QuestionItem[] }>(url);
      setQuestions(normalizeList(data));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load questions.");
    } finally {
      setLoading(false);
    }
  }, [search, filterType, filterSubject, filterDifficulty, filterStatus]);

  useEffect(() => {
    fetchSubjects();
  }, [fetchSubjects]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  function openCreateModal() {
    setEditingId(null);
    setFormError(null);
    setTitle("");
    setQuestionType("coding");
    setSubjectId(subjects[0]?.id ? String(subjects[0].id) : "");
    setTopic("");
    setDifficulty("medium");
    setMarks("10");
    setNegativeMarks("0");
    setStatus("published");

    setCodingStatement("");
    setCodingExplanation("");
    setIoFormat("");
    setConstraints("");
    setHints("");
    setAllowedLanguages(["c", "cpp", "java", "python"]);
    setTimeLimitMs("2000");
    setMemoryLimitKb("262144");
    setMaxAttempts("10");
    setSampleIo([{ input: "", output: "", explanation: "" }]);
    setTestCases([{ input_data: "", expected_output: "", is_hidden: false, weight: 1, order: 0 }]);

    setMcqStatement("");
    setMcqOptions(DEFAULT_MCQ_OPTIONS.map((o) => ({ ...o })));
    setCorrectAnswers(["A"]);
    setMcqExplanation("");

    setModalOpen(true);
  }

  function openEditModal(q: QuestionItem) {
    setEditingId(q.id);
    setFormError(null);
    setTitle(q.title);
    setQuestionType(q.question_type);
    setSubjectId(q.subject ? String(q.subject) : "");
    setTopic(q.topic ?? "");
    setDifficulty(q.difficulty);
    setMarks(String(q.marks));
    setNegativeMarks(String(q.negative_marks));
    setStatus(q.status);

    if (q.coding_detail) {
      setCodingStatement(q.coding_detail.statement ?? "");
      setCodingExplanation(q.coding_detail.explanation ?? "");
      setIoFormat(q.coding_detail.io_format ?? "");
      setConstraints(q.coding_detail.constraints ?? "");
      setHints(q.coding_detail.hints ?? "");
      setAllowedLanguages(
        q.coding_detail.allowed_languages?.length
          ? q.coding_detail.allowed_languages
          : ["c", "cpp", "java", "python"]
      );
      setTimeLimitMs(String(q.coding_detail.time_limit_ms ?? 2000));
      setMemoryLimitKb(String(q.coding_detail.memory_limit_kb ?? 262144));
      setMaxAttempts(String(q.coding_detail.max_attempts ?? 10));
      setSampleIo(
        q.coding_detail.sample_io?.length
          ? q.coding_detail.sample_io
          : [{ input: "", output: "", explanation: "" }]
      );
    }
    setTestCases(
      q.test_cases?.length
        ? q.test_cases.map((tc, i) => ({ ...tc, order: tc.order ?? i }))
        : [{ input_data: "", expected_output: "", is_hidden: false, weight: 1, order: 0 }]
    );

    if (q.mcq_detail) {
      setMcqStatement(q.mcq_detail.statement ?? "");
      const opts = Array.isArray(q.mcq_detail.options) ? q.mcq_detail.options : DEFAULT_MCQ_OPTIONS;
      setMcqOptions(opts.map((o) => ({ id: String(o.id), text: String(o.text) })));
      setCorrectAnswers(
        Array.isArray(q.mcq_detail.correct_answers) ? q.mcq_detail.correct_answers.map(String) : []
      );
      setMcqExplanation(q.mcq_detail.explanation ?? "");
    }

    setModalOpen(true);
  }

  async function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError("Question title is required.");
      return;
    }

    const payload: Record<string, unknown> = {
      title: title.trim(),
      question_type: questionType,
      subject: subjectId ? Number(subjectId) : null,
      topic: topic.trim(),
      difficulty,
      marks: Number(marks) || 1,
      negative_marks: Number(negativeMarks) || 0,
      status,
    };

    if (questionType === "coding") {
      if (!codingStatement.trim()) {
        setFormError("Problem statement is required for coding questions.");
        return;
      }
      payload.coding_detail = {
        statement: codingStatement.trim(),
        explanation: codingExplanation.trim(),
        io_format: ioFormat.trim(),
        constraints: constraints.trim(),
        hints: hints.trim(),
        allowed_languages: allowedLanguages.length ? allowedLanguages : ["python"],
        time_limit_ms: Number(timeLimitMs) || 2000,
        memory_limit_kb: Number(memoryLimitKb) || 262144,
        max_attempts: Number(maxAttempts) || 10,
        sample_io: sampleIo.filter((s) => s.input.trim() || s.output.trim()),
      };
      payload.test_cases = testCases
        .filter((tc) => tc.input_data.trim() || tc.expected_output.trim())
        .map((tc, idx) => ({
          input_data: tc.input_data,
          expected_output: tc.expected_output,
          is_hidden: tc.is_hidden,
          weight: Number(tc.weight) || 1,
          order: idx,
        }));
    } else {
      const validOpts = mcqOptions.filter((o) => o.text.trim());
      if (validOpts.length < 2) {
        setFormError("MCQ questions must have at least 2 non-empty options.");
        return;
      }
      const validCorrect = correctAnswers.filter((ans) => validOpts.some((o) => o.id === ans));
      if (validCorrect.length === 0) {
        setFormError("Please select at least one correct answer.");
        return;
      }
      if (questionType === "mcq_single" && validCorrect.length !== 1) {
        setFormError("Single-choice MCQ must have exactly 1 correct answer.");
        return;
      }
      payload.mcq_detail = {
        statement: mcqStatement.trim() || title.trim(),
        options: validOpts,
        correct_answers: validCorrect,
        explanation: mcqExplanation.trim(),
      };
    }

    setSaving(true);
    try {
      if (editingId) {
        await apiPatch(`/api/questionbank/questions/${editingId}/`, payload);
      } else {
        await apiPost("/api/questionbank/questions/", payload);
      }
      setModalOpen(false);
      await fetchQuestions();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Failed to save question.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(id: number) {
    try {
      await apiPost(`/api/questionbank/questions/${id}/archive/`);
      await fetchQuestions();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to archive question.");
    }
  }

  async function handlePublish(id: number) {
    try {
      await apiPost(`/api/questionbank/questions/${id}/publish/`);
      await fetchQuestions();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to publish question.");
    }
  }

  function toggleLang(lang: string) {
    setAllowedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  }

  function toggleCorrectAnswer(optId: string) {
    if (questionType === "mcq_single") {
      setCorrectAnswers([optId]);
    } else {
      setCorrectAnswers((prev) =>
        prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
      );
    }
  }

  return (
    <PortalShell
      requiredRole={["TEACHER", "HOD", "ADMIN"]}
      title="Question Bank"
      subtitle="Create, edit, filter, and archive coding problems and MCQs with public & hidden test cases"
    >
      <div className="space-y-6">
        {/* Top Action & Filter Bar */}
        <div className="flex flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, topic, or statement..."
                className="w-full rounded-lg border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/portal/teacher/questionbank/import"
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#0F2942] transition hover:bg-[#F8FAFC]"
              >
                <FileUp className="h-4 w-4" />
                Import from Word/PDF
              </Link>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1E3A8A]"
              >
                <Plus className="h-4 w-4" />
                New Question
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
            >
              <option value="">All Question Types</option>
              <option value="coding">Coding</option>
              <option value="mcq_single">MCQ (Single Choice)</option>
              <option value="mcq_multi">MCQ (Multiple Choice)</option>
            </select>

            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
            >
              <option value="">All Subjects</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.code} — {subj.name}
                </option>
              ))}
            </select>

            <select
              value={filterDifficulty}
              onChange={(e) => setFilterDifficulty(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
            >
              <option value="">All Difficulties</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
            >
              <option value="">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        {errorMsg ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        ) : null}

        {/* Questions Table */}
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-[#64748B]">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading question bank...
            </div>
          ) : questions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 p-12 text-center text-sm text-[#64748B]">
              <BookOpen className="h-8 w-8 text-slate-400" />
              <p>No questions match your current filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Question</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Subject / Topic</th>
                    <th className="px-4 py-3">Difficulty</th>
                    <th className="px-4 py-3">Marks</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {questions.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F172A]">{q.title}</div>
                        {q.question_type === "coding" && q.test_cases ? (
                          <div className="mt-0.5 text-xs text-[#64748B]">
                            {q.test_cases.filter((tc) => !tc.is_hidden).length} public,{" "}
                            {q.test_cases.filter((tc) => tc.is_hidden).length} hidden test cases
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#334155]">
                          {q.question_type === "coding" ? (
                            <Code2 className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          {q.question_type === "coding"
                            ? "Coding"
                            : q.question_type === "mcq_single"
                              ? "MCQ Single"
                              : "MCQ Multi"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-[#0F172A]">
                          {q.subject_code ? `${q.subject_code} — ${q.subject_name}` : "General"}
                        </div>
                        {q.topic ? (
                          <div className="text-xs text-[#64748B]">{q.topic}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize",
                            DIFFICULTY_BADGE[q.difficulty]
                          )}
                        >
                          {q.difficulty}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#0F172A]">
                        +{q.marks}
                        {Number(q.negative_marks) > 0 ? (
                          <span className="ml-1 text-rose-600">(-{q.negative_marks})</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize",
                            STATUS_BADGE[q.status]
                          )}
                        >
                          {q.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(q)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          {q.status !== "published" ? (
                            <button
                              type="button"
                              onClick={() => handlePublish(q.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              Publish
                            </button>
                          ) : null}
                          {q.status !== "archived" ? (
                            <button
                              type="button"
                              onClick={() => handleArchive(q.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Question Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
              <h2 className="text-lg font-bold text-[#0F172A]">
                {editingId ? "Edit Question" : "Create Question"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-[#64748B] hover:bg-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="flex-1 space-y-5 overflow-y-auto p-6">
              {formError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                  {formError}
                </div>
              ) : null}

              {/* Basic Metadata */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Question Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Two Sum Problem or Time Complexity of Merge Sort"
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Question Type
                  </label>
                  <select
                    value={questionType}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setQuestionType(e.target.value as QuestionType)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] disabled:bg-slate-100"
                  >
                    <option value="coding">Coding</option>
                    <option value="mcq_single">MCQ (Single Choice)</option>
                    <option value="mcq_multi">MCQ (Multiple Choice)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">Subject</label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  >
                    <option value="">General / Unassigned</option>
                    {subjects.map((subj) => (
                      <option key={subj.id} value={subj.id}>
                        {subj.code} — {subj.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">Topic</label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., Arrays, Recursion, Trees"
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Difficulty
                    </label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-sm text-[#0F172A]"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">Marks</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={marks}
                      onChange={(e) => setMarks(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-2 text-sm text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Negative
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={negativeMarks}
                      onChange={(e) => setNegativeMarks(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-2 text-sm text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>

              {/* Coding Question Fields */}
              {questionType === "coding" ? (
                <div className="space-y-4 border-t border-[#E2E8F0] pt-4">
                  <h3 className="text-sm font-bold text-[#0F172A]">Coding Problem Details</h3>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Problem Statement *
                    </label>
                    <textarea
                      rows={4}
                      value={codingStatement}
                      onChange={(e) => setCodingStatement(e.target.value)}
                      placeholder="Describe the problem, expected behavior, and edge cases..."
                      className="w-full rounded-lg border border-[#CBD5E1] p-3 text-sm text-[#0F172A]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        I/O Format
                      </label>
                      <textarea
                        rows={2}
                        value={ioFormat}
                        onChange={(e) => setIoFormat(e.target.value)}
                        placeholder="First line contains N..."
                        className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Constraints
                      </label>
                      <textarea
                        rows={2}
                        value={constraints}
                        onChange={(e) => setConstraints(e.target.value)}
                        placeholder="1 <= N <= 10^5"
                        className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Time Limit (ms)
                      </label>
                      <input
                        type="number"
                        value={timeLimitMs}
                        onChange={(e) => setTimeLimitMs(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Memory Limit (KB)
                      </label>
                      <input
                        type="number"
                        value={memoryLimitKb}
                        onChange={(e) => setMemoryLimitKb(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Max Attempts
                      </label>
                      <input
                        type="number"
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(e.target.value)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                      Allowed Languages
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

                  {/* Test Cases */}
                  <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                        Test Cases (Public &amp; Hidden)
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          setTestCases((prev) => [
                            ...prev,
                            {
                              input_data: "",
                              expected_output: "",
                              is_hidden: true,
                              weight: 1,
                              order: prev.length,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Test Case
                      </button>
                    </div>

                    {testCases.map((tc, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-3 rounded-lg border border-[#E2E8F0] bg-white p-3 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-4">
                          <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                            Input (stdin)
                          </label>
                          <textarea
                            rows={2}
                            value={tc.input_data}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTestCases((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, input_data: val } : item))
                              );
                            }}
                            className="w-full rounded border border-[#CBD5E1] p-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                            Expected Output
                          </label>
                          <textarea
                            rows={2}
                            value={tc.expected_output}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTestCases((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expected_output: val } : item
                                )
                              );
                            }}
                            className="w-full rounded border border-[#CBD5E1] p-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex flex-col justify-between gap-2 sm:col-span-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1">
                              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                                Weight
                              </label>
                              <input
                                type="number"
                                min="0.5"
                                step="0.5"
                                value={tc.weight}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 1;
                                  setTestCases((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, weight: val } : item))
                                  );
                                }}
                                className="w-full rounded border border-[#CBD5E1] px-2 py-1 text-xs"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setTestCases((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, is_hidden: !item.is_hidden } : item
                                  )
                                )
                              }
                              className={cn(
                                "mt-4 inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium",
                                tc.is_hidden
                                  ? "border-amber-200 bg-amber-50 text-amber-800"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                              )}
                            >
                              {tc.is_hidden ? (
                                <>
                                  <EyeOff className="h-3 w-3" /> Hidden
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" /> Public
                                </>
                              )}
                            </button>
                            {testCases.length > 1 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setTestCases((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="mt-4 rounded p-1 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* MCQ Question Fields */
                <div className="space-y-4 border-t border-[#E2E8F0] pt-4">
                  <h3 className="text-sm font-bold text-[#0F172A]">MCQ Details</h3>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Question Statement
                    </label>
                    <textarea
                      rows={3}
                      value={mcqStatement}
                      onChange={(e) => setMcqStatement(e.target.value)}
                      placeholder="Enter the full MCQ question prompt..."
                      className="w-full rounded-lg border border-[#CBD5E1] p-3 text-sm text-[#0F172A]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#334155]">
                        Options (select correct answer{questionType === "mcq_multi" ? "s" : ""})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const nextId = String.fromCharCode(65 + mcqOptions.length);
                          setMcqOptions((prev) => [...prev, { id: nextId, text: "" }]);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-xs font-medium"
                      >
                        <Plus className="h-3 w-3" /> Add Option
                      </button>
                    </div>

                    {mcqOptions.map((opt, idx) => (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type={questionType === "mcq_single" ? "radio" : "checkbox"}
                          name="mcq-correct"
                          checked={correctAnswers.includes(opt.id)}
                          onChange={() => toggleCorrectAnswer(opt.id)}
                          className="h-4 w-4"
                        />
                        <span className="w-6 text-xs font-bold text-[#334155]">{opt.id}.</span>
                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMcqOptions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, text: val } : item))
                            );
                          }}
                          placeholder={`Option ${opt.id}`}
                          className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm"
                        />
                        {mcqOptions.length > 2 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setMcqOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Explanation (shown after evaluation)
                    </label>
                    <textarea
                      rows={2}
                      value={mcqExplanation}
                      onChange={(e) => setMcqExplanation(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-[#334155]">Status:</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as QuestionStatus)}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="pending_approval">Pending Approval</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#334155] hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {editingId ? "Save Changes" : "Create Question"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </PortalShell>
  );
}
