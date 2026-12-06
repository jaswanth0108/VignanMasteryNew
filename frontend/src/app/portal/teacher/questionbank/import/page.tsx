"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  FileUp,
  Info,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost, apiUpload } from "@/lib/api";
import { cn } from "@/lib/utils";

type QuestionType = "mcq_single" | "mcq_multi" | "coding";
type Difficulty = "easy" | "medium" | "hard";
type SaveStatus = "draft" | "published";

interface SubjectItem {
  id: number;
  name: string;
  code: string;
}

interface McqOption {
  id: string;
  text: string;
}

interface ExtractedItem {
  index: number;
  title: string;
  statement: string;
  question_type: QuestionType;
  options?: McqOption[];
  code_block?: string;
  suggested_marks?: number;
  difficulty?: Difficulty;
  topic?: string;
}

interface ImportBatch {
  id: number;
  uploaded_by: number;
  uploaded_by_name?: string;
  subject: number | null;
  subject_name?: string | null;
  file_name: string;
  file_type: "docx" | "pdf" | "scanned_pdf";
  status: "pending_review" | "completed";
  extracted_items: ExtractedItem[];
  ocr_used: boolean;
  created_at: string;
}

interface EditableReviewItem {
  key: string;
  selected: boolean;
  title: string;
  statement: string;
  question_type: QuestionType;
  difficulty: Difficulty;
  marks: string;
  topic: string;
  options: McqOption[];
  correct_answers: string[];
  explanation: string;
  code_block: string;
}

interface ApproveResponse {
  batch_id: number;
  status: string;
  created_count: number;
  questions: Array<{ id: number; title: string; status: string }>;
}

function normalizeList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.results)) return data.results;
  return [];
}

const DEFAULT_OPTIONS: McqOption[] = [
  { id: "A", text: "" },
  { id: "B", text: "" },
  { id: "C", text: "" },
  { id: "D", text: "" },
];

function toEditableItems(items: ExtractedItem[]): EditableReviewItem[] {
  return items.map((item, idx) => {
    const opts =
      item.options && item.options.length > 0
        ? item.options.map((o, oIdx) => ({
            id: o.id || String.fromCharCode(65 + oIdx),
            text: o.text || "",
          }))
        : DEFAULT_OPTIONS.map((o) => ({ ...o }));

    return {
      key: `${item.index ?? idx}-${idx}`,
      selected: true,
      title: item.title || `Imported Question ${idx + 1}`,
      statement: item.statement || "",
      question_type: item.question_type || "mcq_single",
      difficulty: item.difficulty || "medium",
      marks: String(item.suggested_marks ?? 1),
      topic: item.topic || "",
      options: opts,
      correct_answers: [],
      explanation: "",
      code_block: item.code_block || "",
    };
  });
}

export default function QuestionBankImportPage() {
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ocrDisabledNotice, setOcrDisabledNotice] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<ApproveResponse | null>(null);

  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [items, setItems] = useState<EditableReviewItem[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("draft");

  const fetchSubjects = useCallback(async () => {
    try {
      const data = await apiGet<SubjectItem[] | { results?: SubjectItem[] }>(
        "/api/academics/subjects/"
      );
      setSubjects(normalizeList(data));
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void fetchSubjects();
  }, [fetchSubjects]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setErrorMsg("Please choose a .docx or .pdf file to upload.");
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setOcrDisabledNotice(null);
    setSuccessResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (selectedSubject) {
        formData.append("subject", selectedSubject);
      }

      const res = await apiUpload<ImportBatch>("/api/questionbank/import/upload/", formData);
      setBatch(res);
      setItems(toEditableItems(res.extracted_items || []));
      if (res.subject && !selectedSubject) {
        setSelectedSubject(String(res.subject));
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = err.payload as
          | { ocr_enabled?: boolean; feature_flag?: string; detail?: string }
          | undefined;
        if (payload?.ocr_enabled === false || payload?.feature_flag === "ENABLE_OCR") {
          setOcrDisabledNotice(
            payload.detail ||
              "Scanned PDF detected, but OCR is currently disabled (ENABLE_OCR=False). Please upload a text-based .docx or .pdf file, or ask an Admin to enable OCR."
          );
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg("Failed to upload and parse the document.");
      }
    } finally {
      setUploading(false);
    }
  }

  function updateItem(index: number, patch: Partial<EditableReviewItem>) {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function toggleSelectAll(checked: boolean) {
    setItems((prev) => prev.map((item) => ({ ...item, selected: checked })));
  }

  function updateOptionText(itemIdx: number, optIdx: number, text: string) {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        const nextOpts = item.options.map((opt, oIdx) =>
          oIdx === optIdx ? { ...opt, text } : opt
        );
        return { ...item, options: nextOpts };
      })
    );
  }

  function addOption(itemIdx: number) {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        const nextLetter = String.fromCharCode(65 + item.options.length);
        return {
          ...item,
          options: [...item.options, { id: nextLetter, text: "" }],
        };
      })
    );
  }

  function removeOption(itemIdx: number, optIdx: number) {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== itemIdx || item.options.length <= 2) return item;
        const removedId = item.options[optIdx].id;
        return {
          ...item,
          options: item.options.filter((_, oIdx) => oIdx !== optIdx),
          correct_answers: item.correct_answers.filter((id) => id !== removedId),
        };
      })
    );
  }

  function toggleCorrectAnswer(itemIdx: number, optId: string) {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        if (item.question_type === "mcq_single") {
          return { ...item, correct_answers: [optId] };
        }
        const exists = item.correct_answers.includes(optId);
        return {
          ...item,
          correct_answers: exists
            ? item.correct_answers.filter((id) => id !== optId)
            : [...item.correct_answers, optId],
        };
      })
    );
  }

  async function handleApproveAndSave() {
    if (!batch) return;
    setErrorMsg(null);

    const selected = items.filter((item) => item.selected);
    if (selected.length === 0) {
      setErrorMsg("Please select at least one question to approve and save.");
      return;
    }

    for (let i = 0; i < selected.length; i++) {
      const q = selected[i];
      if (!q.title.trim() || !q.statement.trim()) {
        setErrorMsg(`Selected question "${q.title || `#${i + 1}`}" needs both a title and statement.`);
        return;
      }
      if (q.question_type !== "coding") {
        const validOpts = q.options.filter((o) => o.text.trim());
        if (validOpts.length < 2) {
          setErrorMsg(`MCQ "${q.title}" must have at least 2 non-empty options.`);
          return;
        }
        const validCorrect = q.correct_answers.filter((ans) =>
          validOpts.some((o) => o.id === ans)
        );
        if (validCorrect.length === 0) {
          setErrorMsg(`Please select a correct answer for MCQ "${q.title}".`);
          return;
        }
      }
    }

    setApproving(true);
    try {
      const payload: {
        subject?: number;
        items: Array<Record<string, unknown>>;
      } = {
        items: selected.map((q) => {
          const base: Record<string, unknown> = {
            title: q.title.trim(),
            question_type: q.question_type,
            statement: q.statement.trim(),
            topic: q.topic.trim(),
            difficulty: q.difficulty,
            marks: Number(q.marks) || 1,
            negative_marks: 0,
            status: saveStatus,
            explanation: q.explanation.trim(),
          };
          if (q.question_type !== "coding") {
            const validOpts = q.options.filter((o) => o.text.trim());
            base.options = validOpts;
            base.correct_answers = q.correct_answers.filter((ans) =>
              validOpts.some((o) => o.id === ans)
            );
          } else if (q.code_block.trim()) {
            base.constraints = q.code_block.trim();
          }
          return base;
        }),
      };

      if (selectedSubject) {
        payload.subject = Number(selectedSubject);
      }

      const res = await apiPost<ApproveResponse>(
        `/api/questionbank/import/${batch.id}/approve/`,
        payload
      );
      setSuccessResult(res);
      setBatch({ ...batch, status: "completed" });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to save approved questions.");
    } finally {
      setApproving(false);
    }
  }

  const selectedCount = items.filter((i) => i.selected).length;
  const allSelected = items.length > 0 && selectedCount === items.length;

  return (
    <PortalShell
      requiredRole={["TEACHER", "HOD", "ADMIN"]}
      title="Import Questions from Word / PDF"
      subtitle="Upload .docx or .pdf question papers, review extracted candidates, and approve items into the Question Bank"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/portal/teacher/questionbank"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F2942] hover:text-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Question Bank
          </Link>
        </div>

        {/* Never Auto-Publish Notice + Single-line Format Hint */}
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <div>
              <p className="font-semibold">Human Review Required</p>
              <p className="mt-0.5 text-xs text-blue-800">
                Extracted questions are never auto-published. Review statements, options, marks,
                and answer keys below, then explicitly approve &amp; save them (defaults to{" "}
                <span className="font-semibold">Draft</span>).
              </p>
              <p className="mt-1.5 text-xs text-blue-900">
                <span className="font-semibold">Document Format:</span> Use numbered questions (
                <code>Q1.</code>, <code>1.</code>) with options <code>A)-D)</code>,{" "}
                <code>Answer:</code>, and triple-backtick code blocks (<code>```</code>) in{" "}
                <code>.docx</code> or <code>.pdf</code>.
              </p>
            </div>
          </div>
          <a
            href="/samples/questions_import_sample.docx"
            download="questions_import_sample.docx"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-blue-100"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Sample .docx
          </a>
        </div>

        {ocrDisabledNotice && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">OCR Disabled for Scanned PDFs</p>
              <p className="mt-0.5 text-xs text-amber-800">{ocrDisabledNotice}</p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successResult && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                Successfully imported{" "}
                <strong>{successResult.created_count}</strong> question(s) into the Question
                Bank.
              </span>
            </div>
            <Link
              href="/portal/teacher/questionbank"
              className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              View Question Bank
            </Link>
          </div>
        )}

        {/* Upload Card */}
        <form
          onSubmit={handleUpload}
          className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-[#0F2942]">1. Upload Document</h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Supported formats: Microsoft Word (<code>.docx</code>) and text-based PDF (
            <code>.pdf</code>).
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Question Document (.docx or .pdf)
              </label>
              <label className="mt-1.5 flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 hover:border-[#1E3A8A]">
                <div className="flex items-center gap-3">
                  <FileUp className="h-5 w-5 text-[#0F2942]" />
                  <span className="text-sm text-[#0F172A]">
                    {file ? file.name : "Choose a .docx or .pdf file..."}
                  </span>
                </div>
                <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-[#0F2942] shadow-sm">
                  Browse
                </span>
                <input
                  type="file"
                  accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    setErrorMsg(null);
                    setOcrDisabledNotice(null);
                  }}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Default Subject (Optional)
              </label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A]"
              >
                <option value="">General / Unassigned</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1E3A8A] disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting Questions...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Upload &amp; Extract
                </>
              )}
            </button>
          </div>
        </form>

        {/* Extracted Candidates Review */}
        {batch && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-[#0F2942]" />
                <div>
                  <h2 className="text-sm font-bold text-[#0F2942]">
                    2. Review Extracted Candidates ({items.length})
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Batch #{batch.id} &middot; {batch.file_name} ({batch.file_type.toUpperCase()})
                    {batch.ocr_used ? " · OCR Used" : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Select All ({selectedCount}/{items.length})
                </label>

                <select
                  value={saveStatus}
                  onChange={(e) => setSaveStatus(e.target.value as SaveStatus)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
                  aria-label="Target Question Status"
                >
                  <option value="draft">Save as Draft (Recommended)</option>
                  <option value="published">Save &amp; Publish</option>
                </select>

                <button
                  type="button"
                  disabled={approving || selectedCount === 0 || batch.status === "completed"}
                  onClick={() => void handleApproveAndSave()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {approving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve &amp; Save ({selectedCount})
                    </>
                  )}
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">
                No candidate questions could be detected in this file. Try formatting questions
                with numbered prefixes (e.g., <code>1. ...</code>, <code>Q1. ...</code>) and
                options (<code>A) ...</code>, <code>B) ...</code>).
              </div>
            ) : (
              <div className="space-y-4">
                {items.map((item, idx) => (
                  <div
                    key={item.key}
                    className={cn(
                      "rounded-xl border bg-white p-5 shadow-sm transition",
                      item.selected ? "border-[#1E3A8A]/40" : "border-[#E2E8F0] opacity-70"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-[#0F2942]">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => updateItem(idx, { selected: e.target.checked })}
                          className="h-4 w-4 rounded border-[#CBD5E1]"
                        />
                        Candidate #{idx + 1}
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={item.question_type}
                          onChange={(e) =>
                            updateItem(idx, {
                              question_type: e.target.value as QuestionType,
                              correct_answers: [],
                            })
                          }
                          className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
                        >
                          <option value="mcq_single">MCQ (Single)</option>
                          <option value="mcq_multi">MCQ (Multiple)</option>
                          <option value="coding">Coding</option>
                        </select>

                        <select
                          value={item.difficulty}
                          onChange={(e) =>
                            updateItem(idx, { difficulty: e.target.value as Difficulty })
                          }
                          className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
                        >
                          <option value="easy">Easy</option>
                          <option value="medium">Medium</option>
                          <option value="hard">Hard</option>
                        </select>

                        <div className="flex items-center gap-1">
                          <span className="text-xs text-[#64748B]">Marks:</span>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={item.marks}
                            onChange={(e) => updateItem(idx, { marks: e.target.value })}
                            className="w-16 rounded-md border border-[#CBD5E1] px-2 py-1 text-xs text-[#0F172A]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-[#64748B]">
                          Title
                        </label>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => updateItem(idx, { title: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#64748B]">
                          Topic
                        </label>
                        <input
                          type="text"
                          value={item.topic}
                          placeholder="e.g. Arrays, Trees"
                          onChange={(e) => updateItem(idx, { topic: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#0F172A]"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <label className="block text-xs font-semibold text-[#64748B]">
                        Question Statement
                      </label>
                      <textarea
                        rows={3}
                        value={item.statement}
                        onChange={(e) => updateItem(idx, { statement: e.target.value })}
                        className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                      />
                    </div>

                    {item.question_type !== "coding" ? (
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#64748B]">
                            Options (Check the correct answer
                            {item.question_type === "mcq_multi" ? "s" : ""})
                          </span>
                          <button
                            type="button"
                            onClick={() => addOption(idx)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Option
                          </button>
                        </div>

                        <div className="space-y-2">
                          {item.options.map((opt, oIdx) => {
                            const isCorrect = item.correct_answers.includes(opt.id);
                            return (
                              <div key={`${opt.id}-${oIdx}`} className="flex items-center gap-2">
                                <input
                                  type={item.question_type === "mcq_single" ? "radio" : "checkbox"}
                                  name={`correct-${item.key}`}
                                  checked={isCorrect}
                                  onChange={() => toggleCorrectAnswer(idx, opt.id)}
                                  className="h-4 w-4 text-[#0F2942]"
                                  title="Mark as correct answer"
                                />
                                <span className="w-6 text-center text-xs font-bold text-[#0F2942]">
                                  {opt.id}
                                </span>
                                <input
                                  type="text"
                                  value={opt.text}
                                  onChange={(e) => updateOptionText(idx, oIdx, e.target.value)}
                                  placeholder={`Option ${opt.id}`}
                                  className="flex-1 rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#0F172A]"
                                />
                                {item.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => removeOption(idx, oIdx)}
                                    className="rounded p-1 text-[#64748B] hover:bg-rose-50 hover:text-rose-600"
                                    title="Remove option"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      item.code_block && (
                        <div className="mt-3">
                          <label className="block text-xs font-semibold text-[#64748B]">
                            Extracted Code / Constraints
                          </label>
                          <textarea
                            rows={3}
                            value={item.code_block}
                            onChange={(e) => updateItem(idx, { code_block: e.target.value })}
                            className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A]"
                          />
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
