"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Maximize2,
  MonitorOff,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { apiPost } from "@/lib/api";

export type ViolationEventType =
  | "fullscreen_exit"
  | "tab_switch"
  | "blur"
  | "copy_paste"
  | "right_click"
  | "devtools"
  | "duplicate_session"
  | "refresh";

interface ViolationResponse {
  strike_number?: number;
  auto_submitted?: boolean;
  status?: string;
  detail?: string;
}

export interface ExamRuntimeGuardProps {
  attemptId: number | string;
  examTitle: string;
  isSubmitted: boolean;
  initialStrikes?: number;
  onAutoSubmit: (reason: string) => void;
  onViolationLogged?: (event: {
    event_type: ViolationEventType;
    strike_number?: number;
    message?: string;
  }) => void;
  backHref?: string;
  children: React.ReactNode;
}

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function requestDocumentFullscreen(): Promise<void> {
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (el.requestFullscreen) {
    await el.requestFullscreen();
  } else if (el.webkitRequestFullscreen) {
    await el.webkitRequestFullscreen();
  } else {
    throw new Error("Fullscreen API is not supported in this browser.");
  }
}

function isMobileEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  const narrowViewport = window.innerWidth < 1024;
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ""
  );
  return narrowViewport || mobileUa;
}

export function ExamRuntimeGuard({
  attemptId,
  examTitle,
  isSubmitted,
  initialStrikes = 0,
  onAutoSubmit,
  onViolationLogged,
  backHref = "/portal/student/exams",
  children,
}: ExamRuntimeGuardProps) {
  const [isMobileBlocked, setIsMobileBlocked] = useState(false);
  const [fullscreenReady, setFullscreenReady] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [strikeCount, setStrikeCount] = useState<number>(initialStrikes);
  const [warningStrike, setWarningStrike] = useState<1 | 2 | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const hasEnteredFullscreenRef = useRef(false);
  const autoSubmittedRef = useRef(false);
  const strikeCountRef = useRef<number>(initialStrikes);
  const lastVisibilityEventRef = useRef(0);
  const lastThrottleMapRef = useRef<Record<string, number>>({});
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    strikeCountRef.current = Math.max(strikeCountRef.current, initialStrikes);
    setStrikeCount((prev) => Math.max(prev, initialStrikes));
  }, [initialStrikes]);

  useEffect(() => {
    const checkViewport = () => {
      setIsMobileBlocked(isMobileEnvironment());
    };
    checkViewport();
    window.addEventListener("resize", checkViewport);
    return () => window.removeEventListener("resize", checkViewport);
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const logViolation = useCallback(
    async (
      eventType: ViolationEventType,
      details: Record<string, unknown> = {},
      overrideStrike?: number
    ): Promise<ViolationResponse | null> => {
      if (isSubmitted || autoSubmittedRef.current) return null;
      try {
        const res = await apiPost<ViolationResponse>(
          `/api/exams/attempts/${attemptId}/violation/`,
          {
            event_type: eventType,
            ...(overrideStrike !== undefined ? { strike_number: overrideStrike } : {}),
            details: {
              ...details,
              occurred_at_client: new Date().toISOString(),
            },
          }
        );
        onViolationLogged?.({
          event_type: eventType,
          strike_number: res?.strike_number ?? overrideStrike,
        });
        return res;
      } catch {
        onViolationLogged?.({
          event_type: eventType,
          strike_number: overrideStrike,
        });
        return null;
      }
    },
    [attemptId, isSubmitted, onViolationLogged]
  );

  const handleEnterFullscreen = useCallback(async () => {
    setFullscreenError(null);
    if (isMobileEnvironment()) {
      setIsMobileBlocked(true);
      return;
    }
    try {
      if (!getFullscreenElement()) {
        await requestDocumentFullscreen();
      }
      hasEnteredFullscreenRef.current = true;
      setFullscreenReady(true);
      setWarningStrike(null);
    } catch (err) {
      setFullscreenError(
        err instanceof Error
          ? err.message
          : "Unable to enter full-screen mode. Please allow full-screen in your browser."
      );
    }
  }, []);

  // Fullscreen exit 3-strike handler
  useEffect(() => {
    if (!fullscreenReady || isSubmitted) return;

    const handleFullscreenChange = () => {
      if (isSubmitted || autoSubmittedRef.current) return;
      const activeFs = getFullscreenElement();
      if (!activeFs && hasEnteredFullscreenRef.current) {
        const next = strikeCountRef.current + 1;
        strikeCountRef.current = next;
        setStrikeCount(next);

        if (next >= 3) {
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            setWarningStrike(null);
            onAutoSubmit("fullscreen_3_strikes");
          }
        } else if (next === 2) {
          setWarningStrike(2);
        } else {
          setWarningStrike(1);
        }

        void logViolation(
          "fullscreen_exit",
          { strike: next, max_strikes: 3 },
          next
        ).then((res) => {
          if (res?.auto_submitted || res?.status === "auto_submitted") {
            if (!autoSubmittedRef.current) {
              autoSubmittedRef.current = true;
              setWarningStrike(null);
              onAutoSubmit("fullscreen_3_strikes");
            }
          }
        });
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, [fullscreenReady, isSubmitted, logViolation, onAutoSubmit]);

  // Tab switch, blur, copy/paste, right-click, devtools detection
  useEffect(() => {
    if (!fullscreenReady || isSubmitted) return;

    const canEmit = (key: string, cooldownMs: number) => {
      const now = Date.now();
      const last = lastThrottleMapRef.current[key] ?? 0;
      if (now - last < cooldownMs) return false;
      lastThrottleMapRef.current[key] = now;
      return true;
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !isSubmitted && !autoSubmittedRef.current) {
        lastVisibilityEventRef.current = Date.now();
        showToast("Tab switch detected and logged for proctoring review.");
        void logViolation("tab_switch", { visibility_state: document.visibilityState });
      }
    };

    const handleWindowBlur = () => {
      if (isSubmitted || autoSubmittedRef.current) return;
      if (Date.now() - lastVisibilityEventRef.current < 700) return;
      if (!canEmit("blur", 2000)) return;
      showToast("Window focus lost — this event has been logged.");
      void logViolation("blur", { reason: "window_blur" });
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (canEmit("right_click", 2000)) {
        showToast("Right-click is disabled during the exam and has been logged.");
        void logViolation("right_click", { target: (e.target as HTMLElement)?.tagName });
      }
    };

    const handleClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
      if (canEmit("copy_paste", 2000)) {
        showToast("Copy/Cut/Paste is disabled during the exam and has been logged.");
        void logViolation("copy_paste", { action: e.type });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevtoolsShortcut =
        e.key === "F12" ||
        (ctrlOrMeta && e.shiftKey && ["I", "J", "C"].includes(key)) ||
        (ctrlOrMeta && key === "U");

      if (isDevtoolsShortcut) {
        e.preventDefault();
        if (canEmit("devtools", 3000)) {
          showToast("Developer tools shortcut blocked and logged.");
          void logViolation("devtools", { key: e.key, shift: e.shiftKey, ctrl: ctrlOrMeta });
        }
      }
    };

    const devtoolsInterval = setInterval(() => {
      if (isSubmitted || autoSubmittedRef.current) return;
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      if ((widthDiff > 220 || heightDiff > 240) && canEmit("devtools_resize", 15000)) {
        showToast("Suspicious window/devtools resize detected and logged.");
        void logViolation("devtools", { widthDiff, heightDiff });
      }
    }, 3000);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("copy", handleClipboard);
    document.addEventListener("cut", handleClipboard);
    document.addEventListener("paste", handleClipboard);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearInterval(devtoolsInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("copy", handleClipboard);
      document.removeEventListener("cut", handleClipboard);
      document.removeEventListener("paste", handleClipboard);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [fullscreenReady, isSubmitted, logViolation, showToast]);

  if (isMobileBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-700">
            <MonitorOff className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-[#0F172A]">
            Desktop Browser Required
          </h1>
          <p className="mt-2 text-sm text-[#64748B]">
            Assessments and coding exams cannot be taken on mobile phones or narrow
            viewports (minimum width 1024px required). Please switch to a desktop or
            laptop computer.
          </p>
          <Link
            href={backHref}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Exams
          </Link>
        </div>
      </div>
    );
  }

  if (!fullscreenReady && !isSubmitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0F2942] text-white">
              <Maximize2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Proctored Exam Environment
              </p>
              <h1 className="text-lg font-semibold text-[#0F172A]">{examTitle}</h1>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#0F172A]">
            <p className="font-medium">Before entering full-screen mode:</p>
            <ul className="list-disc space-y-1.5 pl-5 text-[#64748B]">
              <li>
                Full-screen mode is mandatory. Exiting full-screen counts as a strike
                (1st warning, 2nd final warning, 3rd automatic submission).
              </li>
              <li>
                Tab switches, window focus loss, right-click, copy/paste, and developer
                tool shortcuts are detected and logged.
              </li>
              <li>
                Your answers and code drafts are auto-saved continuously to both the
                server and local browser recovery storage.
              </li>
            </ul>
          </div>

          {fullscreenError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {fullscreenError}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            <button
              type="button"
              onClick={handleEnterFullscreen}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E3A8A]"
            >
              <ShieldCheck className="h-4 w-4" />
              Enter Full-Screen &amp; Continue
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#F8FAFC]">
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-md items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 shadow-lg">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>{toastMessage}</span>
        </div>
      )}

      {warningStrike !== null && !isSubmitted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 shadow-xl">
            <div className="mb-3 flex items-center gap-3">
              <div
                className={
                  warningStrike === 2
                    ? "flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-700"
                    : "flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700"
                }
              >
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                  Full-Screen Exit Detected — Strike {strikeCount} of 3
                </p>
                <h2 className="text-base font-bold text-[#0F172A]">
                  {warningStrike === 2
                    ? "Final Warning Before Auto-Submit"
                    : "Warning: Return to Full-Screen"}
                </h2>
              </div>
            </div>

            <p className="text-sm text-[#64748B]">
              {warningStrike === 2
                ? "This is your final warning. Exiting full-screen mode one more time (3rd strike) will immediately auto-submit your exam."
                : "You exited full-screen mode. This event has been recorded. Please re-enter full-screen immediately to continue."}
            </p>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={handleEnterFullscreen}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
              >
                <Maximize2 className="h-4 w-4" />
                Re-enter Full-Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
