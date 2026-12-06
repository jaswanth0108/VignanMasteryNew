"use client";

import { Clock, Code2, History, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  CodeEditorPanel,
  DEFAULT_CODE_TEMPLATES,
  LANGUAGE_LABELS,
  type CodeExecutionResult,
  type SupportedLanguage,
} from "@/components/CodeEditorPanel";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PracticeSubmission extends CodeExecutionResult {
  id: number;
  language: SupportedLanguage;
  source_code: string;
  stdin: string;
  created_at: string;
}

function normalizeList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.results)) return data.results;
  return [];
}

export default function StudentPracticeCompilerPage() {
  const [language, setLanguage] = useState<SupportedLanguage>("python");
  const [code, setCode] = useState<string>(DEFAULT_CODE_TEMPLATES.python);
  const [stdin, setStdin] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CodeExecutionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [submissions, setSubmissions] = useState<PracticeSubmission[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await apiGet<PracticeSubmission[] | { results: PracticeSubmission[] }>(
        "/api/judge/practice/submissions/"
      );
      setSubmissions(normalizeList(data));
    } catch {
      // History load error is non-fatal for the compiler UI
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  async function handleRun() {
    setRunning(true);
    setErrorMsg(null);
    try {
      const response = await apiPost<PracticeSubmission>("/api/judge/practice/run/", {
        language,
        source_code: code,
        stdin,
      });
      setResult(response);
      if (response.id) {
        setSelectedId(response.id);
      }
      await fetchHistory();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Failed to execute code. Please try again.");
      }
    } finally {
      setRunning(false);
    }
  }

  function handleSelectSubmission(item: PracticeSubmission) {
    setSelectedId(item.id);
    setLanguage(item.language);
    setCode(item.source_code);
    setStdin(item.stdin ?? "");
    setResult({
      status: item.status,
      stdout: item.stdout,
      stderr: item.stderr,
      compile_output: item.compile_output,
      execution_time_ms: item.execution_time_ms,
      memory_kb: item.memory_kb,
    });
    setErrorMsg(null);
  }

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Practice Compiler"
      subtitle="Write, compile, and test C, C++, Java, and Python programs with custom input"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <CodeEditorPanel
            language={language}
            onLanguageChange={setLanguage}
            code={code}
            onCodeChange={setCode}
            stdin={stdin}
            onStdinChange={setStdin}
            onRun={handleRun}
            running={running}
            result={result}
            errorMessage={errorMsg}
            editorHeight="440px"
          />
        </div>

        <aside className="lg:col-span-4">
          <div className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#0F2942]" />
                <h2 className="text-sm font-semibold text-[#0F172A]">Recent Practice Runs</h2>
              </div>
              <button
                type="button"
                onClick={fetchHistory}
                disabled={loadingHistory}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-medium text-[#334155] hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={cn("h-3 w-3", loadingHistory && "animate-spin")} />
                Refresh
              </button>
            </div>

            <div className="max-h-[560px] divide-y divide-[#E2E8F0] overflow-y-auto">
              {loadingHistory && submissions.length === 0 ? (
                <div className="flex items-center justify-center gap-2 p-8 text-xs text-[#64748B]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading submissions...
                </div>
              ) : submissions.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-xs text-[#64748B]">
                  <Code2 className="h-6 w-6 text-slate-400" />
                  <p>No practice runs yet. Execute your first program to see history here.</p>
                </div>
              ) : (
                submissions.map((item) => {
                  const isSelected = selectedId === item.id;
                  const isAccepted = item.status === "accepted";
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectSubmission(item)}
                      className={cn(
                        "flex w-full flex-col gap-1.5 px-4 py-3 text-left transition hover:bg-slate-50",
                        isSelected && "bg-blue-50/70"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {LANGUAGE_LABELS[item.language] ?? item.language.toUpperCase()}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize",
                            isAccepted
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          )}
                        >
                          {item.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                        {typeof item.execution_time_ms === "number" ? (
                          <span>{item.execution_time_ms} ms</span>
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>
    </PortalShell>
  );
}
