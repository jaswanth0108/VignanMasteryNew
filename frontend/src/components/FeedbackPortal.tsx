"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  Filter,
  MessageSquarePlus,
  ShieldCheck,
  Star,
  UserCheck,
} from "lucide-react";
import { ApiError, apiGet, apiPost, type UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

export type FeedbackCategory =
  | "teacher"
  | "subject"
  | "laboratory"
  | "infrastructure"
  | "general"
  | "anon_suggestion"
  | "anon_complaint";

export interface FeedbackEntryItem {
  id: number;
  category: FeedbackCategory;
  rating: number;
  description: string;
  is_anonymous: boolean;
  student: number | null;
  student_name?: string | null;
  department?: number | null;
  department_name?: string | null;
  target_teacher?: number | null;
  target_teacher_name?: string | null;
  target_subject?: number | null;
  target_subject_name?: string | null;
  created_at: string;
}

interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

interface TeacherOption {
  id: number;
  employee_id?: string;
  full_name?: string;
  user_full_name?: string;
  department_code?: string;
}

interface SubjectOption {
  id: number;
  code: string;
  name: string;
}

const FEEDBACK_CATEGORIES: { value: FeedbackCategory; label: string; forcedAnonymous?: boolean }[] = [
  { value: "teacher", label: "Teacher" },
  { value: "subject", label: "Subject/Course" },
  { value: "laboratory", label: "Laboratory" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "general", label: "General College" },
  { value: "anon_suggestion", label: "Anonymous Suggestion", forcedAnonymous: true },
  { value: "anon_complaint", label: "Anonymous Complaint", forcedAnonymous: true },
];

const CATEGORY_LABEL_MAP: Record<FeedbackCategory, string> = {
  teacher: "Teacher",
  subject: "Subject/Course",
  laboratory: "Laboratory",
  infrastructure: "Infrastructure",
  general: "General College",
  anon_suggestion: "Anonymous Suggestion",
  anon_complaint: "Anonymous Complaint",
};

function unwrapList<T>(res: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.results)) return res.results;
  return [];
}

function StarRatingDisplay({ rating }: { rating: number }) {
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`Rated ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={cn(
            "h-4 w-4",
            value <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"
          )}
          aria-hidden="true"
        />
      ))}
      <span className="ml-1.5 font-mono text-xs font-semibold text-[#0F172A]">
        {rating}/5
      </span>
    </div>
  );
}

export function FeedbackPortal({ role }: { role: UserRole }) {
  const isStudent = role === "STUDENT";

  const [entries, setEntries] = useState<FeedbackEntryItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmationBanner, setConfirmationBanner] = useState<string | null>(null);

  // Student form state
  const [category, setCategory] = useState<FeedbackCategory>("teacher");
  const [rating, setRating] = useState<number>(5);
  const [description, setDescription] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [departmentId, setDepartmentId] = useState<string>("");
  const [targetTeacherId, setTargetTeacherId] = useState<string>("");
  const [targetSubjectId, setTargetSubjectId] = useState<string>("");
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);

  // Reviewer filters (HOD / Principal / Admin)
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [anonymousFilter, setAnonymousFilter] = useState<string>("ALL");

  const isForcedAnonymous =
    category === "anon_suggestion" || category === "anon_complaint";
  const effectiveAnonymous = isForcedAnonymous || isAnonymous;

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (!isStudent) {
        if (categoryFilter !== "ALL") params.set("category", categoryFilter);
        if (departmentFilter !== "ALL") params.set("department", departmentFilter);
        if (anonymousFilter !== "ALL") params.set("is_anonymous", anonymousFilter);
      }
      const query = params.toString();
      const url = query ? `/api/feedback/?${query}` : "/api/feedback/";
      const res = await apiGet<FeedbackEntryItem[] | { results?: FeedbackEntryItem[] }>(url);
      setEntries(unwrapList(res));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load feedback.");
    } finally {
      setLoading(false);
    }
  }, [isStudent, categoryFilter, departmentFilter, anonymousFilter]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      if (isStudent) {
        try {
          const ctx = await apiGet<{
            department?: DepartmentOption | null;
            teachers?: TeacherOption[];
            subjects?: SubjectOption[];
          }>("/api/academics/my-context/");
          if (!active) return;
          setDepartments(ctx.department ? [ctx.department] : []);
          if (ctx.department) {
            setDepartmentId(String(ctx.department.id));
          }
          setTeachers(Array.isArray(ctx.teachers) ? ctx.teachers : []);
          setSubjects(Array.isArray(ctx.subjects) ? ctx.subjects : []);
        } catch {
          // Ignore if context endpoint fails
        }
        return;
      }

      const results = await Promise.allSettled([
        apiGet<DepartmentOption[] | { results?: DepartmentOption[] }>(
          "/api/institution/departments/"
        ),
      ]);
      if (!active) return;

      if (results[0]?.status === "fulfilled") {
        setDepartments(
          unwrapList(
            results[0].value as DepartmentOption[] | { results?: DepartmentOption[] }
          )
        );
      }
    }

    void loadOptions();
    return () => {
      active = false;
    };
  }, [isStudent]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConfirmationBanner(null);

    if (!description.trim()) {
      setError("Please enter a description for your feedback.");
      return;
    }

    if (!consentAccepted) {
      setError("Please confirm the feedback consent checkbox before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        category,
        rating,
        description: description.trim(),
        is_anonymous: effectiveAnonymous,
      };
      if (departmentId) payload.department = Number(departmentId);
      if (category === "teacher" && targetTeacherId) {
        payload.target_teacher = Number(targetTeacherId);
      }
      if (category === "subject" && targetSubjectId) {
        payload.target_subject = Number(targetSubjectId);
      }

      await apiPost<FeedbackEntryItem>("/api/feedback/", payload);

      setDescription("");
      setRating(5);
      setTargetTeacherId("");
      setTargetSubjectId("");
      setConfirmationBanner(
        effectiveAnonymous
          ? "Your anonymous feedback has been submitted. Your student identity was not stored."
          : "Your feedback has been submitted and recorded in your feedback history."
      );
      await loadFeedback();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit feedback.");
    } finally {
      setSubmitting(false);
    }
  }

  const stats = useMemo(() => {
    const total = entries.length;
    const avg =
      total > 0
        ? (entries.reduce((acc, item) => acc + item.rating, 0) / total).toFixed(1)
        : "—";
    const anonCount = entries.filter((item) => item.is_anonymous).length;
    return { total, avg, anonCount };
  }, [entries]);

  return (
    <div className="space-y-6">
      {confirmationBanner && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{confirmationBanner}</span>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Student Submission Form */}
      {isStudent && (
        <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0]">
              <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">Submit Feedback</h2>
              <p className="text-xs text-[#64748B]">
                Share constructive feedback on academics, facilities, or campus services.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* 7-Category Selector */}
            <div>
              <span className="block text-xs font-semibold text-[#0F172A]">
                Feedback Category
              </span>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {FEEDBACK_CATEGORIES.map((cat) => {
                  const selected = category === cat.value;
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setCategory(cat.value)}
                      className={cn(
                        "rounded-md border px-3 py-2 text-left text-sm font-medium transition-colors",
                        selected
                          ? "border-[#0F2942] bg-[#0F2942] text-white"
                          : "border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
                      )}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Target Fields */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {departments.length > 0 && (
                <div>
                  <label
                    htmlFor="fb-department"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Department (Optional)
                  </label>
                  <select
                    id="fb-department"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  >
                    <option value="">Not specified</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {category === "teacher" && teachers.length > 0 && (
                <div>
                  <label
                    htmlFor="fb-teacher"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Target Teacher (Optional)
                  </label>
                  <select
                    id="fb-teacher"
                    value={targetTeacherId}
                    onChange={(e) => setTargetTeacherId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  >
                    <option value="">Select teacher...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name ?? t.user_full_name ?? t.employee_id ?? `Teacher #${t.id}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {category === "subject" && subjects.length > 0 && (
                <div>
                  <label
                    htmlFor="fb-subject"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Target Subject (Optional)
                  </label>
                  <select
                    id="fb-subject"
                    value={targetSubjectId}
                    onChange={(e) => setTargetSubjectId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A]"
                  >
                    <option value="">Select subject...</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 1-5 Star Rating */}
            <div>
              <span className="block text-xs font-semibold text-[#0F172A]">
                Rating (1 to 5 Stars)
              </span>
              <div className="mt-2 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={`Rate ${value} star${value > 1 ? "s" : ""}`}
                    className="rounded p-1 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  >
                    <Star
                      className={cn(
                        "h-6 w-6",
                        value <= rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-300"
                      )}
                    />
                  </button>
                ))}
                <span className="ml-2 font-mono text-xs font-semibold text-[#64748B]">
                  {rating} / 5
                </span>
              </div>
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="fb-description"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Feedback Description
              </label>
              <textarea
                id="fb-description"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your experience, observation, or suggestion..."
                className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            {/* Anonymous Toggle + Privacy Notice */}
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#0F2942]"
                    aria-hidden="true"
                  />
                  <div>
                    <label
                      htmlFor="fb-anonymous"
                      className="text-sm font-semibold text-[#0F172A]"
                    >
                      Submit Anonymously
                    </label>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {isForcedAnonymous
                        ? "This category is strictly anonymous. Your student identity is never stored in the database."
                        : "When enabled, your student identity is excluded from reviewer records."}
                    </p>
                  </div>
                </div>
                <input
                  id="fb-anonymous"
                  name="is_anonymous"
                  type="checkbox"
                  checked={effectiveAnonymous}
                  disabled={isForcedAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942] focus:ring-[#1E3A8A]"
                />
              </div>

              <div className="mt-3 flex items-start gap-2.5 border-t border-[#E2E8F0] pt-3">
                <input
                  id="fb-consent"
                  name="fb_consent"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942] focus:ring-[#1E3A8A]"
                />
                <label htmlFor="fb-consent" className="text-xs leading-relaxed text-[#475569]">
                  I confirm that this feedback is accurate and consent to its review under the{" "}
                  <a href="/privacy" className="font-semibold text-[#1E3A8A] underline">
                    Privacy Policy
                  </a>{" "}
                  and{" "}
                  <a href="/terms" className="font-semibold text-[#1E3A8A] underline">
                    Terms &amp; Conditions
                  </a>
                  .
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Submit Feedback"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Reviewer Filters & Summary (HOD / Principal / Admin) */}
      {!isStudent && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Feedback Entries
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">{stats.total}</p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Average Rating
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">{stats.avg} / 5</p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Anonymous Submissions
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">{stats.anonCount}</p>
            </div>
          </section>

          <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                <Filter className="h-4 w-4" aria-hidden="true" />
                <span>Filter Feedback</span>
              </div>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
              >
                <option value="ALL">All Categories</option>
                {FEEDBACK_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>

              {role !== "HOD" && departments.length > 0 && (
                <select
                  aria-label="Filter by department"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Filter by anonymity"
                value={anonymousFilter}
                onChange={(e) => setAnonymousFilter(e.target.value)}
                className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A]"
              >
                <option value="ALL">Anonymous &amp; Identified</option>
                <option value="true">Anonymous Only</option>
                <option value="false">Identified Only</option>
              </select>
            </div>
          </section>
        </>
      )}

      {/* Feedback List (Own non-anonymous history for Student; filtered list for Reviewers) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2942]">
            {isStudent ? "My Non-Anonymous Feedback History" : "Submitted Feedback"}
          </h2>
          {isStudent && (
            <span className="text-xs text-[#64748B]">
              Anonymous submissions are not linked to your account.
            </span>
          )}
        </div>

        {loading ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
            Loading feedback...
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
            {isStudent
              ? "You have not submitted any non-anonymous feedback yet."
              : "No feedback entries match the selected filters."}
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#F8FAFC] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#0F2942] ring-1 ring-[#E2E8F0]">
                      {CATEGORY_LABEL_MAP[entry.category] ?? entry.category}
                    </span>
                    {entry.is_anonymous ? (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>Anonymous</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-[#1E3A8A]">
                        <UserCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{entry.student_name ?? "Identified Student"}</span>
                      </span>
                    )}
                    {entry.department_name && (
                      <span className="rounded bg-[#F8FAFC] px-2 py-0.5 text-xs text-[#64748B] ring-1 ring-[#E2E8F0]">
                        {entry.department_name}
                      </span>
                    )}
                  </div>

                  <StarRatingDisplay rating={entry.rating} />
                </div>

                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#0F172A]">
                  {entry.description}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#E2E8F0] pt-2.5 text-xs text-[#64748B]">
                  {entry.target_teacher_name && (
                    <span>
                      Teacher:{" "}
                      <strong className="text-[#0F172A]">
                        {entry.target_teacher_name}
                      </strong>
                    </span>
                  )}
                  {entry.target_subject_name && (
                    <span>
                      Subject:{" "}
                      <strong className="text-[#0F172A]">
                        {entry.target_subject_name}
                      </strong>
                    </span>
                  )}
                  <span>Submitted: {new Date(entry.created_at).toLocaleString()}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
