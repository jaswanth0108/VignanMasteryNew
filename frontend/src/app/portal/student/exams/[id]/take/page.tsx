"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  FileText,
  Flag,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Terminal,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { ExamRuntimeGuard } from "@/components/ExamRuntimeGuard";
import { ApiError, apiGet, apiPost, fetchMe, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[300px] items-center justify-center bg-slate-950 text-xs text-slate-400">
      Loading Monaco Code Editor...
    </div>
  ),
});

type SupportedLanguage = "c" | "cpp" | "java" | "python";

const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  c: "C (GCC)",
  cpp: "C++ (G++)",
  java: "Java",
  python: "Python 3",
};

const MONACO_LANGUAGE_MAP: Record<SupportedLanguage, string> = {
  c: "c",
  cpp: "cpp",
  java: "java",
  python: "python",
};

const STARTER_TEMPLATES: Record<SupportedLanguage, string> = {
  c: `#include <stdio.h>\n\nint main(void) {\n    // Write your solution here\n    return 0;\n}\n`,
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your solution here\n    return 0;\n}\n`,
  java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your solution here\n    }\n}\n`,
  python: `def solve():\n    # Write your solution here\n    pass\n\nif __name__ == "__main__":\n    solve()\n`,
};

interface McqOption {
  id: string;
  text: string;
}

interface SampleIOItem {
  input: string;
  output: string;
  explanation?: string;
}

interface ExamQuestionPayload {
  id: number;
  question_id?: number;
  question_type: "mcq_single" | "mcq_multi" | "coding";
  section?: string;
  title?: string;
  topic?: string;
  difficulty?: string;
  marks: number;
  negative_marks?: number;
  statement: string;
  options?: Array<McqOption | string>;
  io_format?: string;
  constraints?: string;
  sample_io?: SampleIOItem[];
  public_test_cases?: Array<{ id?: number; input_data?: string; expected_output?: string }>;
  hints?: string | string[];
  allowed_languages?: string[];
  time_limit_ms?: number;
  memory_limit_kb?: number;
}

interface SavedAnswerPayload {
  question_id: number;
  mcq_selected?: string[] | string | null;
  code_draft?: string | null;
  language?: string | null;
  is_marked_for_review?: boolean;
  is_saved?: boolean;
  last_saved_at?: string | null;
}

interface AttemptStateResponse {
  attempt_id?: number;
  id?: number;
  exam_id?: number;
  exam_title?: string;
  exam_type?: string;
  status?: string;
  server_time?: string;
  server_deadline?: string;
  remaining_seconds?: number;
  strike_count?: number;
  allowed_languages?: string[];
  attempt?: {
    id?: number;
    exam_id?: number;
    status?: string;
    started_at?: string;
    server_deadline?: string;
    remaining_seconds?: number;
    strike_count?: number;
    is_flagged?: boolean;
  };
  exam?: {
    id?: number;
    title?: string;
    exam_type?: string;
    duration_minutes?: number;
    allowed_languages?: string[];
  };
  questions?: ExamQuestionPayload[];
  answers?: SavedAnswerPayload[];
}

interface LocalAnswerState {
  mcq_selected: string[];
  code_draft: string;
  language: SupportedLanguage;
  is_marked_for_review: boolean;
  is_saved: boolean;
  updated_at: number;
}

interface PublicTestCaseResult {
  test_case_id?: number;
  passed: boolean;
  status?: string;
  input?: string;
  input_data?: string;
  expected_output?: string;
  actual_output?: string;
  stdout?: string;
  stderr?: string;
  time_ms?: number;
  memory_kb?: number;
}

interface CodeExecutionResult {
  status?: string;
  stdout?: string;
  stderr?: string;
  compile_output?: string;
  execution_time_ms?: number;
  memory_kb?: number;
  passed_tests?: number;
  total_tests?: number;
  score?: number;
  test_results?: PublicTestCaseResult[];
  public_results?: PublicTestCaseResult[];
  results?: PublicTestCaseResult[];
  detail?: string;
}

function normalizeOptions(raw?: Array<McqOption | string>): McqOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    if (typeof item === "string") {
      return { id: String.fromCharCode(65 + idx), text: item };
    }
    return {
      id: String(item.id ?? String.fromCharCode(65 + idx)),
      text: String(item.text ?? ""),
    };
  });
}

function normalizeLanguage(lang?: string | null, allowed?: SupportedLanguage[]): SupportedLanguage {
  const lower = (lang || "").toLowerCase() as SupportedLanguage;
  if (["c", "cpp", "java", "python"].includes(lower)) {
    if (!allowed || allowed.length === 0 || allowed.includes(lower)) {
      return lower;
    }
  }
  return allowed && allowed.length > 0 ? allowed[0] : "python";
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

function getRecoveryKey(attemptId: number | string): string {
  return `vignan_exam_recovery_${attemptId}`;
}

function ExamTakeContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const examId = params.id;
  const queryAttemptId = searchParams.get("attempt");

  const [attemptId, setAttemptId] = useState<number | null>(
    queryAttemptId ? Number(queryAttemptId) : null
  );
  const [examTitle, setExamTitle] = useState("Proctored Assessment");
  const [questions, setQuestions] = useState<ExamQuestionPayload[]>([]);
  const [answersMap, setAnswersMap] = useState<Record<number, LocalAnswerState>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<"mcq" | "coding">("mcq");
  const [mcqIndex, setMcqIndex] = useState(0);
  const [codingIndex, setCodingIndex] = useState(0);
  const [showHints, setShowHints] = useState(false);

  // Timer & connection state
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [pendingRetries, setPendingRetries] = useState<Record<number, LocalAnswerState>>({});
  const [initialStrikes, setInitialStrikes] = useState(0);

  // Coding run/submit state
  const [runningCode, setRunningCode] = useState(false);
  const [submittingCode, setSubmittingCode] = useState(false);
  const [codeResult, setCodeResult] = useState<CodeExecutionResult | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  // Final exam submit state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    submitted: boolean;
    reason?: string;
    message?: string;
  }>({ submitted: false });

  const deadlineMsRef = useRef<number | null>(null);
  const autoSubmitFiredRef = useRef(false);
  const codeAutosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Separate MCQ & Coding questions
  const mcqQuestions = useMemo(
    () => questions.filter((q) => q.question_type !== "coding"),
    [questions]
  );
  const codingQuestions = useMemo(
    () => questions.filter((q) => q.question_type === "coding"),
    [questions]
  );
  const hasMcq = mcqQuestions.length > 0;
  const hasCoding = codingQuestions.length > 0;

  // Persist to localStorage recovery copy
  const writeLocalRecovery = useCallback(
    (attId: number, map: Record<number, LocalAnswerState>) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(getRecoveryKey(attId), JSON.stringify(map));
      } catch {
        // Ignore storage quota errors
      }
    },
    []
  );

  // Load auth + attempt + state
  useEffect(() => {
    let active = true;

    async function init() {
      const token = getAuthToken();
      if (!token) {
        router.replace("/login?role=student");
        return;
      }

      try {
        await fetchMe();
      } catch {
        if (active) router.replace("/login?role=student");
        return;
      }

      try {
        let resolvedAttemptId = queryAttemptId ? Number(queryAttemptId) : null;
        if (!resolvedAttemptId) {
          const started = await apiPost<{
            id?: number;
            attempt_id?: number;
            attempt?: { id?: number };
          }>(`/api/exams/${examId}/start/`, {
            viewport_width: typeof window !== "undefined" ? window.innerWidth : 1280,
          });
          resolvedAttemptId =
            started?.id ?? started?.attempt_id ?? started?.attempt?.id ?? null;
        }

        if (!resolvedAttemptId) {
          throw new Error("Could not resolve an active exam attempt.");
        }
        if (!active) return;
        setAttemptId(resolvedAttemptId);

        const state = await apiGet<AttemptStateResponse>(
          `/api/exams/attempts/${resolvedAttemptId}/state/`
        );
        if (!active) return;

        const attemptObj = state.attempt;
        const examObj = state.exam;
        const resolvedTitle = examObj?.title || state.exam_title;
        const resolvedStatus = attemptObj?.status || state.status;
        const resolvedStrikes =
          typeof attemptObj?.strike_count === "number"
            ? attemptObj.strike_count
            : state.strike_count;
        const resolvedRemaining =
          typeof attemptObj?.remaining_seconds === "number"
            ? attemptObj.remaining_seconds
            : state.remaining_seconds;
        const resolvedDeadline = attemptObj?.server_deadline || state.server_deadline;
        const resolvedAllowedLangs = examObj?.allowed_languages || state.allowed_languages;

        if (resolvedTitle) setExamTitle(resolvedTitle);
        if (typeof resolvedStrikes === "number") {
          setInitialStrikes(resolvedStrikes);
        }

        if (
          resolvedStatus === "submitted" ||
          resolvedStatus === "auto_submitted" ||
          resolvedStatus === "evaluated"
        ) {
          setSubmittedInfo({
            submitted: true,
            reason: resolvedStatus,
            message: "This exam attempt has already been submitted.",
          });
          setLoading(false);
          return;
        }

        const rawQs = (state.questions || []) as unknown as Array<Record<string, unknown>>;
        const qs: ExamQuestionPayload[] = rawQs.map((item) => {
          const detail = (item.question_detail as Record<string, unknown>) || item;
          const mcq = (detail.mcq_detail as Record<string, unknown>) || {};
          const coding = (detail.coding_detail as Record<string, unknown>) || {};
          const qType = (detail.question_type ||
            item.question_type ||
            "mcq_single") as ExamQuestionPayload["question_type"];
          const qPk = Number(detail.id ?? item.question ?? item.id ?? 0);
          return {
            id: qPk,
            question_id: Number(item.question ?? detail.id ?? item.id ?? 0),
            question_type: qType,
            section:
              typeof item.section_name === "string"
                ? item.section_name
                : typeof item.section === "string"
                  ? item.section
                  : undefined,
            title: (detail.title ?? item.title) as string | undefined,
            topic: (detail.topic ?? item.topic) as string | undefined,
            difficulty: (detail.difficulty ?? item.difficulty) as string | undefined,
            marks: Number(item.effective_marks ?? detail.marks ?? item.marks ?? 0),
            negative_marks: Number(detail.negative_marks ?? item.negative_marks ?? 0),
            statement: String(
              (qType === "coding" ? coding.statement : mcq.statement) ||
                detail.statement ||
                item.statement ||
                ""
            ),
            options: (mcq.options || detail.options || item.options || []) as Array<
              McqOption | string
            >,
            io_format: (coding.io_format || detail.io_format || item.io_format) as
              | string
              | undefined,
            constraints: (coding.constraints || detail.constraints || item.constraints) as
              | string
              | undefined,
            sample_io: (coding.sample_io || detail.sample_io || item.sample_io || []) as
              SampleIOItem[],
            public_test_cases: (detail.public_test_cases ||
              item.public_test_cases ||
              []) as Array<{ id?: number; input_data?: string; expected_output?: string }>,
            hints: (coding.hints || detail.hints || item.hints) as
              | string
              | string[]
              | undefined,
            allowed_languages: (coding.allowed_languages ||
              detail.allowed_languages ||
              item.allowed_languages) as string[] | undefined,
            time_limit_ms: (coding.time_limit_ms ||
              detail.time_limit_ms ||
              item.time_limit_ms) as number | undefined,
            memory_limit_kb: (coding.memory_limit_kb ||
              detail.memory_limit_kb ||
              item.memory_limit_kb) as number | undefined,
          };
        });
        setQuestions(qs);

        const firstHasMcq = qs.some((q) => q.question_type !== "coding");
        setActiveSection(firstHasMcq ? "mcq" : "coding");

        // Compute server-synchronized deadline
        if (typeof resolvedRemaining === "number") {
          deadlineMsRef.current = Date.now() + resolvedRemaining * 1000;
          setRemainingSeconds(Math.max(0, Math.floor(resolvedRemaining)));
        } else if (resolvedDeadline) {
          const serverNow = state.server_time
            ? new Date(state.server_time).getTime()
            : Date.now();
          const deadline = new Date(resolvedDeadline).getTime();
          const rem = Math.max(0, Math.floor((deadline - serverNow) / 1000));
          deadlineMsRef.current = Date.now() + rem * 1000;
          setRemainingSeconds(rem);
        }

        // Hydrate answers from server + localStorage recovery
        const initialMap: Record<number, LocalAnswerState> = {};
        for (const q of qs) {
          const qId = q.question_id ?? q.id;
          const allowed = (q.allowed_languages || resolvedAllowedLangs || [
            "c",
            "cpp",
            "java",
            "python",
          ]) as SupportedLanguage[];
          const defaultLang = normalizeLanguage(undefined, allowed);
          initialMap[qId] = {
            mcq_selected: [],
            code_draft: q.question_type === "coding" ? STARTER_TEMPLATES[defaultLang] : "",
            language: defaultLang,
            is_marked_for_review: false,
            is_saved: false,
            updated_at: 0,
          };
        }

        for (const ans of state.answers || []) {
          const selected = Array.isArray(ans.mcq_selected)
            ? ans.mcq_selected.map(String)
            : ans.mcq_selected
              ? [String(ans.mcq_selected)]
              : [];
          const prev = initialMap[ans.question_id];
          const lang = normalizeLanguage(ans.language, undefined);
          initialMap[ans.question_id] = {
            mcq_selected: selected,
            code_draft:
              ans.code_draft !== null && ans.code_draft !== undefined
                ? ans.code_draft
                : prev?.code_draft ?? "",
            language: ans.language ? lang : prev?.language ?? "python",
            is_marked_for_review: Boolean(ans.is_marked_for_review),
            is_saved: Boolean(ans.is_saved),
            updated_at: ans.last_saved_at
              ? new Date(ans.last_saved_at).getTime()
              : Date.now(),
          };
        }

        // Merge localStorage recovery if newer
        if (typeof window !== "undefined") {
          try {
            const rawRecovery = window.localStorage.getItem(
              getRecoveryKey(resolvedAttemptId)
            );
            if (rawRecovery) {
              const recovered = JSON.parse(rawRecovery) as Record<string, LocalAnswerState>;
              for (const [k, rec] of Object.entries(recovered)) {
                const qId = Number(k);
                const serverItem = initialMap[qId];
                if (rec && (!serverItem || rec.updated_at > serverItem.updated_at)) {
                  initialMap[qId] = {
                    ...serverItem,
                    ...rec,
                  };
                }
              }
            }
          } catch {
            // Ignore malformed recovery data
          }
        }

        setAnswersMap(initialMap);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to initialize exam session."
        );
        setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [examId, queryAttemptId, router]);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Final submit handler
  const submitAttempt = useCallback(
    async (reason: string) => {
      if (!attemptId || autoSubmitFiredRef.current) return;
      autoSubmitFiredRef.current = true;
      setSubmittingExam(true);
      try {
        await apiPost(`/api/exams/attempts/${attemptId}/submit/`, {
          submit_reason: reason,
        });
        if (typeof window !== "undefined") {
          try {
            window.localStorage.removeItem(getRecoveryKey(attemptId));
          } catch {
            // ignore
          }
        }
        setSubmittedInfo({
          submitted: true,
          reason,
          message:
            reason === "fullscreen_3_strikes"
              ? "Your exam was automatically submitted due to 3 full-screen exits."
              : reason === "time_expired"
                ? "Time expired! Your exam has been automatically submitted."
                : "Your exam has been submitted successfully.",
        });
      } catch (err) {
        autoSubmitFiredRef.current = false;
        setLoadError(
          err instanceof ApiError ? err.message : "Failed to submit exam. Please retry."
        );
      } finally {
        setSubmittingExam(false);
        setShowSubmitModal(false);
      }
    },
    [attemptId]
  );

  // Server-synchronized countdown tick
  useEffect(() => {
    if (loading || submittedInfo.submitted || deadlineMsRef.current === null) return;

    const timer = setInterval(() => {
      if (deadlineMsRef.current === null) return;
      const secs = Math.max(0, Math.floor((deadlineMsRef.current - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !autoSubmitFiredRef.current) {
        clearInterval(timer);
        void submitAttempt("time_expired");
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [loading, submittedInfo.submitted, submitAttempt]);

  // Autosave to backend + retry queue
  const sendAutosave = useCallback(
    async (qId: number, state: LocalAnswerState) => {
      if (!attemptId || submittedInfo.submitted) return;
      setSaveStatus("saving");
      try {
        await apiPost(`/api/exams/attempts/${attemptId}/autosave/`, {
          question_id: qId,
          mcq_selected: state.mcq_selected,
          code_draft: state.code_draft,
          language: state.language,
          is_marked_for_review: state.is_marked_for_review,
        });
        setSaveStatus("saved");
        setLastSavedAt(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );
        setPendingRetries((prev) => {
          if (!prev[qId]) return prev;
          const copy = { ...prev };
          delete copy[qId];
          return copy;
        });
        setAnswersMap((prev) => {
          const cur = prev[qId];
          if (!cur) return prev;
          return {
            ...prev,
            [qId]: { ...cur, is_saved: true },
          };
        });
      } catch {
        setSaveStatus("error");
        setPendingRetries((prev) => ({ ...prev, [qId]: state }));
      }
    },
    [attemptId, submittedInfo.submitted]
  );

  // Retry failed autosaves periodically & when back online
  useEffect(() => {
    const keys = Object.keys(pendingRetries);
    if (keys.length === 0 || !isOnline || submittedInfo.submitted) return;

    const retryAll = async () => {
      for (const key of keys) {
        const qId = Number(key);
        const payload = pendingRetries[qId];
        if (payload) {
          await sendAutosave(qId, payload);
        }
      }
    };

    const timer = setTimeout(retryAll, 4500);
    return () => clearTimeout(timer);
  }, [pendingRetries, isOnline, submittedInfo.submitted, sendAutosave]);

  const updateAnswerLocal = useCallback(
    (qId: number, patch: Partial<LocalAnswerState>, immediateSave = false) => {
      setAnswersMap((prev) => {
        const existing = prev[qId] ?? {
          mcq_selected: [],
          code_draft: "",
          language: "python" as SupportedLanguage,
          is_marked_for_review: false,
          is_saved: false,
          updated_at: Date.now(),
        };
        const updated: LocalAnswerState = {
          ...existing,
          ...patch,
          updated_at: Date.now(),
        };
        const nextMap = { ...prev, [qId]: updated };
        if (attemptId) {
          writeLocalRecovery(attemptId, nextMap);
        }
        if (immediateSave) {
          void sendAutosave(qId, updated);
        }
        return nextMap;
      });
    },
    [attemptId, sendAutosave, writeLocalRecovery]
  );

  // MCQ helpers
  const currentMcq = mcqQuestions[mcqIndex] ?? null;
  const currentMcqId = currentMcq ? currentMcq.question_id ?? currentMcq.id : null;
  const currentMcqAnswer = currentMcqId ? answersMap[currentMcqId] : undefined;

  function handleSelectMcqOption(optionId: string) {
    if (!currentMcq || !currentMcqId) return;
    const prevSelected = currentMcqAnswer?.mcq_selected ?? [];
    let nextSelected: string[];
    if (currentMcq.question_type === "mcq_multi") {
      nextSelected = prevSelected.includes(optionId)
        ? prevSelected.filter((id) => id !== optionId)
        : [...prevSelected, optionId];
    } else {
      nextSelected = [optionId];
    }
    updateAnswerLocal(currentMcqId, { mcq_selected: nextSelected }, true);
  }

  function handleSaveAndContinueMcq() {
    if (!currentMcqId || !currentMcqAnswer) return;
    void sendAutosave(currentMcqId, currentMcqAnswer);
    if (mcqIndex < mcqQuestions.length - 1) {
      setMcqIndex(mcqIndex + 1);
    } else if (hasCoding) {
      setActiveSection("coding");
    }
  }

  function handleToggleMarkForReview() {
    if (!currentMcqId || !currentMcqAnswer) return;
    updateAnswerLocal(
      currentMcqId,
      { is_marked_for_review: !currentMcqAnswer.is_marked_for_review },
      true
    );
  }

  function handleClearMcqResponse() {
    if (!currentMcqId) return;
    updateAnswerLocal(currentMcqId, { mcq_selected: [] }, true);
  }

  function handleReviewMarked() {
    const markedIndices = mcqQuestions
      .map((q, idx) => ({
        idx,
        marked: Boolean(answersMap[q.question_id ?? q.id]?.is_marked_for_review),
      }))
      .filter((x) => x.marked)
      .map((x) => x.idx);

    if (markedIndices.length === 0) return;
    const nextMarked = markedIndices.find((idx) => idx > mcqIndex) ?? markedIndices[0];
    setMcqIndex(nextMarked);
  }

  // Coding helpers
  const currentCoding = codingQuestions[codingIndex] ?? null;
  const currentCodingId = currentCoding
    ? currentCoding.question_id ?? currentCoding.id
    : null;
  const currentCodingAnswer = currentCodingId ? answersMap[currentCodingId] : undefined;

  const allowedCodingLanguages = useMemo<SupportedLanguage[]>(() => {
    const raw = currentCoding?.allowed_languages;
    if (!Array.isArray(raw) || raw.length === 0) {
      return ["c", "cpp", "java", "python"];
    }
    const valid = raw
      .map((l) => l.toLowerCase() as SupportedLanguage)
      .filter((l) => ["c", "cpp", "java", "python"].includes(l));
    return valid.length > 0 ? valid : ["c", "cpp", "java", "python"];
  }, [currentCoding]);

  function handleCodeChange(val: string | undefined) {
    if (!currentCodingId) return;
    const code = val ?? "";
    updateAnswerLocal(currentCodingId, { code_draft: code }, false);
    if (codeAutosaveTimerRef.current) {
      clearTimeout(codeAutosaveTimerRef.current);
    }
    codeAutosaveTimerRef.current = setTimeout(() => {
      const latest = answersMap[currentCodingId];
      void sendAutosave(currentCodingId, {
        ...(latest ?? {
          mcq_selected: [],
          language: currentCodingAnswer?.language ?? "python",
          is_marked_for_review: false,
          is_saved: false,
          updated_at: Date.now(),
        }),
        code_draft: code,
      });
    }, 1500);
  }

  function handleLanguageChange(lang: SupportedLanguage) {
    if (!currentCodingId) return;
    const currentCode = currentCodingAnswer?.code_draft ?? "";
    const isDefaultTemplate = Object.values(STARTER_TEMPLATES).some(
      (tpl) => tpl.trim() === currentCode.trim()
    );
    const nextCode =
      !currentCode.trim() || isDefaultTemplate ? STARTER_TEMPLATES[lang] : currentCode;
    updateAnswerLocal(
      currentCodingId,
      { language: lang, code_draft: nextCode },
      true
    );
  }

  async function handleRunPublicCode() {
    if (!attemptId || !currentCodingId || !currentCodingAnswer) return;
    setRunningCode(true);
    setCodeError(null);
    setCodeResult(null);
    try {
      await sendAutosave(currentCodingId, currentCodingAnswer);
      const res = await apiPost<CodeExecutionResult>(
        `/api/exams/attempts/${attemptId}/run-code/`,
        {
          question_id: currentCodingId,
          language: currentCodingAnswer.language,
          source_code: currentCodingAnswer.code_draft,
        }
      );
      setCodeResult(res);
    } catch (err) {
      setCodeError(
        err instanceof ApiError ? err.message : "Failed to run code against public tests."
      );
    } finally {
      setRunningCode(false);
    }
  }

  async function handleSubmitCode() {
    if (!attemptId || !currentCodingId || !currentCodingAnswer) return;
    setSubmittingCode(true);
    setCodeError(null);
    setCodeResult(null);
    try {
      await sendAutosave(currentCodingId, currentCodingAnswer);
      const res = await apiPost<CodeExecutionResult>(
        `/api/exams/attempts/${attemptId}/submit-code/`,
        {
          question_id: currentCodingId,
          language: currentCodingAnswer.language,
          source_code: currentCodingAnswer.code_draft,
        }
      );
      setCodeResult(res);
    } catch (err) {
      setCodeError(
        err instanceof ApiError ? err.message : "Failed to submit code for evaluation."
      );
    } finally {
      setSubmittingCode(false);
    }
  }

  // Summary counts for MCQ palette & submit modal
  const mcqStats = useMemo(() => {
    let answered = 0;
    let unanswered = 0;
    let markedOnly = 0;
    let answeredAndMarked = 0;
    for (const q of mcqQuestions) {
      const qId = q.question_id ?? q.id;
      const ans = answersMap[qId];
      const hasAns = (ans?.mcq_selected?.length ?? 0) > 0;
      const isMarked = Boolean(ans?.is_marked_for_review);
      if (hasAns && isMarked) answeredAndMarked++;
      else if (hasAns) answered++;
      else if (isMarked) markedOnly++;
      else unanswered++;
    }
    return { answered, unanswered, markedOnly, answeredAndMarked };
  }, [mcqQuestions, answersMap]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0F2942]" />
        Loading exam session...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-600" />
          <h1 className="mt-3 text-lg font-semibold text-[#0F172A]">
            Unable to Load Exam
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">{loadError}</p>
          <Link
            href="/portal/student/exams"
            className="mt-5 inline-flex items-center rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
          >
            Back to Exams
          </Link>
        </div>
      </div>
    );
  }

  if (submittedInfo.submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-full max-w-lg rounded-xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-3 text-xl font-bold text-[#0F172A]">Exam Submitted</h1>
          <p className="mt-2 text-sm text-[#64748B]">{submittedInfo.message}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/portal/student/exams"
              className="rounded-lg bg-[#0F2942] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
            >
              Return to Exams
            </Link>
            <Link
              href="/portal/student/contests"
              className="rounded-lg border border-[#E2E8F0] px-5 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              View Contests
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingRetryCount = Object.keys(pendingRetries).length;

  return (
    <ExamRuntimeGuard
      attemptId={attemptId ?? examId}
      examTitle={examTitle}
      isSubmitted={submittedInfo.submitted}
      initialStrikes={initialStrikes}
      onAutoSubmit={(reason) => void submitAttempt(reason)}
    >
      <div className="flex h-screen flex-col overflow-hidden bg-[#F8FAFC] text-[#0F172A]">
        {/* Top Distraction-Free Exam Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-2.5 shadow-sm">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-sm font-bold text-[#0F172A] sm:text-base">{examTitle}</h1>
              <div className="flex items-center gap-2 text-xs text-[#64748B]">
                {/* Connection status badge */}
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                    isOnline
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  )}
                >
                  {isOnline ? (
                    <Wifi className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3" />
                  )}
                  {isOnline ? "Online" : "Offline"}
                </span>

                {/* Last-saved timestamp / retry */}
                <span className="inline-flex items-center gap-1">
                  <Save className="h-3 w-3" />
                  {saveStatus === "saving"
                    ? "Saving..."
                    : saveStatus === "error" || pendingRetryCount > 0
                      ? `Saved locally (${pendingRetryCount} pending sync)`
                      : lastSavedAt
                        ? `Saved ${lastSavedAt}`
                        : "Auto-save active"}
                </span>

                {pendingRetryCount > 0 && isOnline && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const [k, v] of Object.entries(pendingRetries)) {
                        void sendAutosave(Number(k), v);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-200"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Save
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Combined Contest Section Switcher */}
          {hasMcq && hasCoding && (
            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => setActiveSection("mcq")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition",
                  activeSection === "mcq"
                    ? "bg-[#0F2942] text-white"
                    : "text-[#64748B] hover:text-[#0F172A]"
                )}
              >
                <FileText className="h-3.5 w-3.5" />
                Section A: MCQ ({mcqQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("coding")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition",
                  activeSection === "coding"
                    ? "bg-[#0F2942] text-white"
                    : "text-[#64748B] hover:text-[#0F172A]"
                )}
              >
                <Code2 className="h-3.5 w-3.5" />
                Section B: Coding ({codingQuestions.length})
              </button>
            </div>
          )}

          {/* Server-Synchronized Countdown & Finish */}
          <div className="flex items-center gap-3">
            {remainingSeconds !== null && (
              <div
                className={cn(
                  "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold",
                  remainingSeconds <= 60
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : remainingSeconds <= 300
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F2942]"
                )}
              >
                <Clock className="h-4 w-4" />
                <span>{formatCountdown(remainingSeconds)}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Send className="h-3.5 w-3.5" />
              Save &amp; Submit Exam
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 overflow-hidden">
          {activeSection === "mcq" && hasMcq && currentMcq ? (
            <div className="grid h-full grid-cols-12">
              {/* Left Panel: MCQ Question Palette */}
              <aside className="col-span-3 flex flex-col justify-between overflow-y-auto border-r border-[#E2E8F0] bg-white p-4">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    Question Palette
                  </h2>

                  <div className="mt-3 grid grid-cols-5 gap-2">
                    {mcqQuestions.map((q, idx) => {
                      const qId = q.question_id ?? q.id;
                      const ans = answersMap[qId];
                      const hasAns = (ans?.mcq_selected?.length ?? 0) > 0;
                      const isMarked = Boolean(ans?.is_marked_for_review);
                      const isCurrent = idx === mcqIndex;

                      // 4 status colors: GREEN answered, RED unanswered, PURPLE marked, GREEN+MARKER answered & marked
                      let colorClasses =
                        "bg-rose-600 text-white border-rose-600 hover:bg-rose-700";
                      if (hasAns && isMarked) {
                        colorClasses =
                          "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700";
                      } else if (hasAns) {
                        colorClasses =
                          "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700";
                      } else if (isMarked) {
                        colorClasses =
                          "bg-purple-600 text-white border-purple-600 hover:bg-purple-700";
                      }

                      return (
                        <button
                          key={qId}
                          type="button"
                          onClick={() => setMcqIndex(idx)}
                          className={cn(
                            "relative flex h-10 w-full items-center justify-center rounded-lg border text-xs font-bold transition",
                            colorClasses,
                            isCurrent && "ring-2 ring-[#0F2942] ring-offset-2"
                          )}
                        >
                          {idx + 1}
                          {hasAns && isMarked && (
                            <span
                              title="Answered & Marked for Review"
                              className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-purple-600"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4-Color Legend */}
                <div className="mt-6 space-y-2 border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 rounded bg-emerald-600" />
                      Answered
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {mcqStats.answered}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 rounded bg-rose-600" />
                      Unanswered
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {mcqStats.unanswered}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 rounded bg-purple-600" />
                      Marked for Review
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {mcqStats.markedOnly}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="relative h-3.5 w-3.5 rounded bg-emerald-600">
                        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-purple-600" />
                      </span>
                      Answered &amp; Marked
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {mcqStats.answeredAndMarked}
                    </span>
                  </div>

                  {mcqStats.markedOnly + mcqStats.answeredAndMarked > 0 && (
                    <button
                      type="button"
                      onClick={handleReviewMarked}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 py-2 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Review Marked
                    </button>
                  )}
                </div>
              </aside>

              {/* Right Panel: Active MCQ Question */}
              <section className="col-span-9 flex flex-col justify-between overflow-y-auto p-6">
                <div className="mx-auto w-full max-w-3xl space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#0F2942] px-2.5 py-1 text-xs font-bold text-white">
                        Question {mcqIndex + 1} of {mcqQuestions.length}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-[#0F172A]">
                        {currentMcq.question_type === "mcq_multi"
                          ? "Multiple Choice (Select all that apply)"
                          : "Single Choice"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span className="rounded bg-emerald-50 px-2.5 py-1 text-emerald-700">
                        +{currentMcq.marks} Marks
                      </span>
                      {currentMcq.negative_marks ? (
                        <span className="rounded bg-rose-50 px-2.5 py-1 text-rose-700">
                          -{currentMcq.negative_marks} Negative
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="whitespace-pre-line rounded-xl border border-[#E2E8F0] bg-white p-5 text-base leading-relaxed text-[#0F172A] shadow-sm">
                    {currentMcq.statement}
                  </div>

                  <div className="space-y-2.5">
                    {normalizeOptions(currentMcq.options).map((opt) => {
                      const isSelected =
                        currentMcqAnswer?.mcq_selected?.includes(opt.id) ?? false;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectMcqOption(opt.id)}
                          className={cn(
                            "flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition",
                            isSelected
                              ? "border-[#0F2942] bg-blue-50/60 ring-1 ring-[#0F2942]"
                              : "border-[#E2E8F0] bg-white hover:border-slate-300 hover:bg-[#F8FAFC]"
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border text-xs font-bold",
                              currentMcq.question_type === "mcq_multi"
                                ? "rounded"
                                : "rounded-full",
                              isSelected
                                ? "border-[#0F2942] bg-[#0F2942] text-white"
                                : "border-slate-300 bg-white text-[#64748B]"
                            )}
                          >
                            {opt.id}
                          </span>
                          <span className="text-[#0F172A]">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* MCQ Bottom Action Bar */}
                <div className="mx-auto mt-6 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMcqIndex((i) => Math.max(0, i - 1))}
                      disabled={mcqIndex === 0}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setMcqIndex((i) => Math.min(mcqQuestions.length - 1, i + 1))
                      }
                      disabled={mcqIndex >= mcqQuestions.length - 1}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleMarkForReview}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition",
                        currentMcqAnswer?.is_marked_for_review
                          ? "border-purple-600 bg-purple-600 text-white"
                          : "border-purple-300 bg-purple-50 text-purple-800 hover:bg-purple-100"
                      )}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      {currentMcqAnswer?.is_marked_for_review
                        ? "Marked for Review"
                        : "Mark for Review"}
                    </button>

                    <button
                      type="button"
                      onClick={handleClearMcqResponse}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveAndContinueMcq}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                    >
                      Save &amp; Continue
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (currentMcqId && currentMcqAnswer) {
                          void sendAutosave(currentMcqId, currentMcqAnswer);
                        }
                        setShowSubmitModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Save &amp; Submit
                    </button>
                  </div>
                </div>
              </section>
            </div>
          ) : hasCoding && currentCoding ? (
            <div className="grid h-full grid-cols-12">
              {/* Left Panel: Problem Statement, I/O Format, Constraints, Sample I/O, Hints */}
              <aside className="col-span-5 flex flex-col overflow-y-auto border-r border-[#E2E8F0] bg-white p-5">
                {codingQuestions.length > 1 && (
                  <div className="mb-4 flex flex-wrap gap-1.5 border-b border-[#E2E8F0] pb-3">
                    {codingQuestions.map((cq, idx) => (
                      <button
                        key={cq.question_id ?? cq.id}
                        type="button"
                        onClick={() => {
                          setCodingIndex(idx);
                          setCodeResult(null);
                          setCodeError(null);
                          setShowHints(false);
                        }}
                        className={cn(
                          "rounded-md px-3 py-1 text-xs font-semibold",
                          idx === codingIndex
                            ? "bg-[#0F2942] text-white"
                            : "border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:text-[#0F172A]"
                        )}
                      >
                        Problem {idx + 1}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#0F172A]">
                    {currentCoding.title || `Coding Problem ${codingIndex + 1}`}
                  </h2>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    {currentCoding.marks} Marks
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-2 text-xs text-[#64748B]">
                  {currentCoding.difficulty && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium uppercase">
                      {currentCoding.difficulty}
                    </span>
                  )}
                  {currentCoding.time_limit_ms && (
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      Time Limit: {currentCoding.time_limit_ms} ms
                    </span>
                  )}
                  {currentCoding.memory_limit_kb && (
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      Memory: {Math.round(currentCoding.memory_limit_kb / 1024)} MB
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-4 text-sm text-[#0F172A]">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      Problem Statement
                    </h3>
                    <div className="mt-1.5 whitespace-pre-line leading-relaxed">
                      {currentCoding.statement}
                    </div>
                  </div>

                  {currentCoding.io_format && (
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        Input / Output Format
                      </h3>
                      <div className="mt-1.5 whitespace-pre-line rounded-lg bg-[#F8FAFC] p-3 text-xs text-[#0F172A]">
                        {currentCoding.io_format}
                      </div>
                    </div>
                  )}

                  {currentCoding.constraints && (
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        Constraints
                      </h3>
                      <pre className="mt-1.5 whitespace-pre-wrap rounded-lg bg-[#F8FAFC] p-3 font-mono text-xs text-[#0F172A]">
                        {currentCoding.constraints}
                      </pre>
                    </div>
                  )}

                  {/* Sample I/O (Public only; hidden test cases never shown) */}
                  {Array.isArray(currentCoding.sample_io) &&
                    currentCoding.sample_io.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                          Sample Input / Output
                        </h3>
                        {currentCoding.sample_io.map((sample, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                          >
                            <p className="font-semibold text-[#0F2942]">
                              Sample {idx + 1}
                            </p>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <div>
                                <span className="text-[11px] font-medium text-[#64748B]">
                                  Input
                                </span>
                                <pre className="mt-1 overflow-x-auto rounded border border-[#E2E8F0] bg-white p-2 font-mono">
                                  {sample.input}
                                </pre>
                              </div>
                              <div>
                                <span className="text-[11px] font-medium text-[#64748B]">
                                  Expected Output
                                </span>
                                <pre className="mt-1 overflow-x-auto rounded border border-[#E2E8F0] bg-white p-2 font-mono">
                                  {sample.output}
                                </pre>
                              </div>
                            </div>
                            {sample.explanation && (
                              <p className="mt-2 text-[#64748B]">{sample.explanation}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Hints */}
                  {currentCoding.hints &&
                    (typeof currentCoding.hints === "string"
                      ? currentCoding.hints.trim().length > 0
                      : currentCoding.hints.length > 0) && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowHints((s) => !s)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] hover:underline"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                          {showHints ? "Hide Hints" : "Show Hints"}
                        </button>
                        {showHints && (
                          <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs text-[#0F172A]">
                            {Array.isArray(currentCoding.hints)
                              ? currentCoding.hints.map((h, i) => (
                                  <p key={i} className="mb-1 last:mb-0">
                                    • {h}
                                  </p>
                                ))
                              : currentCoding.hints}
                          </div>
                        )}
                      </div>
                    )}
                </div>
              </aside>

              {/* Right Panel: Language Selector, Monaco Editor, Run/Submit, Output */}
              <section className="col-span-7 flex flex-col overflow-hidden bg-slate-950 text-slate-100">
                {/* Editor Toolbar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="exam-lang-select"
                      className="text-xs font-medium text-slate-400"
                    >
                      Language:
                    </label>
                    <select
                      id="exam-lang-select"
                      value={currentCodingAnswer?.language ?? "python"}
                      onChange={(e) =>
                        handleLanguageChange(e.target.value as SupportedLanguage)
                      }
                      className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
                    >
                      {allowedCodingLanguages.map((lang) => (
                        <option key={lang} value={lang}>
                          {LANGUAGE_LABELS[lang]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunPublicCode}
                      disabled={runningCode || submittingCode}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      {runningCode ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      Run Public Tests
                    </button>

                    <button
                      type="button"
                      onClick={handleSubmitCode}
                      disabled={runningCode || submittingCode}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {submittingCode ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Submit Code
                    </button>
                  </div>
                </div>

                {/* Monaco Editor */}
                <div className="min-h-0 flex-1">
                  <MonacoEditor
                    height="100%"
                    language={
                      MONACO_LANGUAGE_MAP[currentCodingAnswer?.language ?? "python"]
                    }
                    theme="vs-dark"
                    value={currentCodingAnswer?.code_draft ?? ""}
                    onChange={handleCodeChange}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 14,
                      lineNumbers: "on",
                      automaticLayout: true,
                      scrollBeyondLastLine: false,
                      tabSize: 4,
                    }}
                  />
                </div>

                {/* Output / Errors / Public Test Results Panel */}
                <div className="h-56 shrink-0 overflow-y-auto border-t border-slate-800 bg-slate-900 p-4 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-300">
                      <Terminal className="h-3.5 w-3.5" />
                      Execution Output &amp; Test Results
                    </span>

                    {codeResult?.status && (
                      <span
                        className={cn(
                          "rounded px-2 py-0.5 font-semibold uppercase",
                          codeResult.status === "accepted"
                            ? "bg-emerald-950 text-emerald-300"
                            : "bg-rose-950 text-rose-300"
                        )}
                      >
                        {codeResult.status.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>

                  {codeError && (
                    <div className="rounded border border-rose-800 bg-rose-950/60 p-3 text-rose-300">
                      {codeError}
                    </div>
                  )}

                  {!codeResult && !codeError && (
                    <p className="text-slate-400">
                      Click &quot;Run Public Tests&quot; to test against sample cases, or
                      &quot;Submit Code&quot; to evaluate against all test cases (hidden
                      test details remain private).
                    </p>
                  )}

                  {codeResult && (
                    <div className="space-y-3">
                      {typeof codeResult.passed_tests === "number" &&
                        typeof codeResult.total_tests === "number" && (
                          <div className="flex flex-wrap items-center gap-4 rounded bg-slate-800 px-3 py-2 text-slate-200">
                            <span>
                              Passed:{" "}
                              <strong>
                                {codeResult.passed_tests} / {codeResult.total_tests}
                              </strong>
                            </span>
                            {typeof codeResult.score === "number" && (
                              <span>
                                Score: <strong>{codeResult.score}</strong>
                              </span>
                            )}
                            {typeof codeResult.execution_time_ms === "number" && (
                              <span>Time: {codeResult.execution_time_ms} ms</span>
                            )}
                          </div>
                        )}

                      {codeResult.compile_output && (
                        <div>
                          <p className="font-semibold text-amber-300">Compile Output</p>
                          <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-950 p-2 font-mono text-rose-300">
                            {codeResult.compile_output}
                          </pre>
                        </div>
                      )}

                      {codeResult.stderr && (
                        <div>
                          <p className="font-semibold text-rose-300">Runtime Error</p>
                          <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-950 p-2 font-mono text-rose-300">
                            {codeResult.stderr}
                          </pre>
                        </div>
                      )}

                      {codeResult.stdout && (
                        <div>
                          <p className="font-semibold text-slate-300">Stdout</p>
                          <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-950 p-2 font-mono text-slate-200">
                            {codeResult.stdout}
                          </pre>
                        </div>
                      )}

                      {(codeResult.test_results || codeResult.public_results || codeResult.results) && (
                        <div className="space-y-2">
                          {(
                            codeResult.test_results ||
                            codeResult.public_results ||
                            codeResult.results ||
                            []
                          ).map((tc, idx) => (
                            <div
                              key={idx}
                              className={cn(
                                "rounded border p-2.5",
                                tc.passed
                                  ? "border-emerald-800 bg-emerald-950/30"
                                  : "border-rose-800 bg-rose-950/30"
                              )}
                            >
                              <div className="flex items-center justify-between font-semibold">
                                <span className="inline-flex items-center gap-1.5">
                                  {tc.passed ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5 text-rose-400" />
                                  )}
                                  Public Test Case {idx + 1}
                                </span>
                                <span>{tc.passed ? "Passed" : tc.status || "Failed"}</span>
                              </div>
                              {(tc.input_data !== undefined || tc.input !== undefined) && (
                                <p className="mt-1 font-mono text-[11px] text-slate-400">
                                  Input: {(tc.input_data ?? tc.input) || "(empty)"}
                                </p>
                              )}
                              {tc.expected_output !== undefined && (
                                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                  Expected: {tc.expected_output || "(empty)"}
                                </p>
                              )}
                              {(tc.actual_output !== undefined || tc.stdout !== undefined) && (
                                <p className="mt-0.5 font-mono text-[11px] text-slate-200">
                                  Your Output: {(tc.actual_output ?? tc.stdout) || "(empty)"}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-[#64748B]">
              No questions available in this exam.
            </div>
          )}
        </main>

        {/* Submit Exam Confirmation Modal */}
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
              <h2 className="text-lg font-bold text-[#0F172A]">
                Confirm Exam Submission
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                Once submitted, you cannot modify your answers or re-enter this attempt.
              </p>

              {hasMcq && (
                <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <div>
                    Answered MCQs:{" "}
                    <strong className="text-emerald-700">
                      {mcqStats.answered + mcqStats.answeredAndMarked}
                    </strong>
                  </div>
                  <div>
                    Unanswered MCQs:{" "}
                    <strong className="text-rose-700">{mcqStats.unanswered}</strong>
                  </div>
                  <div>
                    Marked for Review:{" "}
                    <strong className="text-purple-700">
                      {mcqStats.markedOnly + mcqStats.answeredAndMarked}
                    </strong>
                  </div>
                </div>
              )}

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  disabled={submittingExam}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submitAttempt("manual_submit")}
                  disabled={submittingExam}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {submittingExam ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Confirm &amp; Submit
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ExamRuntimeGuard>
  );
}

export default function StudentExamTakePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
          Loading exam runtime...
        </div>
      }
    >
      <ExamTakeContent />
    </Suspense>
  );
}
