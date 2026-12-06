"use client";

import Editor from "@monaco-editor/react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eraser,
  Loader2,
  Play,
  RotateCcw,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type SupportedLanguage = "c" | "cpp" | "java" | "python";

export interface CodeExecutionResult {
  status: string;
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  execution_time_ms?: number | null;
  memory_kb?: number | null;
  passed_tests?: number | null;
  total_tests?: number | null;
  score?: number | null;
}

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  c: "C (GCC)",
  cpp: "C++ (G++)",
  java: "Java (OpenJDK)",
  python: "Python 3",
};

export const DEFAULT_CODE_TEMPLATES: Record<SupportedLanguage, string> = {
  c: `#include <stdio.h>

int main() {
    // Write your C code here
    printf("Hello, World!\\n");
    return 0;
}
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    // Write your C++ code here
    cout << "Hello, World!" << endl;
    return 0;
}
`,
  java: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        // Write your Java code here
        System.out.println("Hello, World!");
    }
}
`,
  python: `# Write your Python 3 code here
def main():
    print("Hello, World!")

if __name__ == "__main__":
    main()
`,
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  accepted: {
    label: "Accepted",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  wrong_answer: {
    label: "Wrong Answer",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  compile_error: {
    label: "Compile Error",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  runtime_error: {
    label: "Runtime Error",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  time_limit_exceeded: {
    label: "Time Limit Exceeded",
    className: "border-orange-200 bg-orange-50 text-orange-700",
  },
  memory_limit_exceeded: {
    label: "Memory Limit Exceeded",
    className: "border-orange-200 bg-orange-50 text-orange-700",
  },
  internal_error: {
    label: "Internal Error",
    className: "border-slate-300 bg-slate-100 text-slate-700",
  },
  queued: {
    label: "Queued",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  running: {
    label: "Running",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
};

export interface CodeEditorPanelProps {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  code: string;
  onCodeChange: (value: string) => void;
  stdin: string;
  onStdinChange: (value: string) => void;
  onRun: () => void;
  running?: boolean;
  result?: CodeExecutionResult | null;
  errorMessage?: string | null;
  allowedLanguages?: SupportedLanguage[];
  onReset?: () => void;
  onClear?: () => void;
  editorHeight?: string;
  runLabel?: string;
  readOnly?: boolean;
}

export function CodeEditorPanel({
  language,
  onLanguageChange,
  code,
  onCodeChange,
  stdin,
  onStdinChange,
  onRun,
  running = false,
  result = null,
  errorMessage = null,
  allowedLanguages = ["c", "cpp", "java", "python"],
  onReset,
  onClear,
  editorHeight = "380px",
  runLabel = "Run Code",
  readOnly = false,
}: CodeEditorPanelProps) {
  const [activeIoTab, setActiveIoTab] = useState<"output" | "stdin">("output");

  const statusKey = result?.status?.toLowerCase() ?? "";
  const statusMeta = STATUS_STYLES[statusKey] ?? {
    label: result?.status ? result.status.replace(/_/g, " ") : "",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  };

  function handleLanguageSelect(nextLang: SupportedLanguage) {
    const isDefaultOrEmpty =
      !code.trim() ||
      Object.values(DEFAULT_CODE_TEMPLATES).some((tpl) => tpl.trim() === code.trim());
    onLanguageChange(nextLang);
    if (isDefaultOrEmpty) {
      onCodeChange(DEFAULT_CODE_TEMPLATES[nextLang]);
    }
  }

  function handleResetTemplate() {
    if (onReset) {
      onReset();
    } else {
      onCodeChange(DEFAULT_CODE_TEMPLATES[language]);
    }
  }

  function handleClearCode() {
    if (onClear) {
      onClear();
    } else {
      onCodeChange("");
      onStdinChange("");
    }
  }

  const hasCompileError = Boolean(result?.compile_output?.trim());
  const hasRuntimeError = Boolean(result?.stderr?.trim());
  const hasStdout = Boolean(result?.stdout !== undefined && result?.stdout !== null && result.stdout !== "");

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="code-lang-select" className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Language
          </label>
          <select
            id="code-lang-select"
            value={language}
            disabled={readOnly || running}
            onChange={(e) => handleLanguageSelect(e.target.value as SupportedLanguage)}
            className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-sm font-medium text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none disabled:opacity-60"
          >
            {allowedLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>

          {result?.status ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize",
                statusMeta.className
              )}
            >
              {statusKey === "accepted" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              {statusMeta.label}
            </span>
          ) : null}

          {typeof result?.execution_time_ms === "number" ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              <Clock className="h-3 w-3 text-slate-500" />
              {result.execution_time_ms} ms
            </span>
          ) : null}

          {typeof result?.memory_kb === "number" ? (
            <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {result.memory_kb} KB
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetTemplate}
            disabled={readOnly || running}
            title="Reset to language template"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleClearCode}
            disabled={readOnly || running}
            title="Clear editor and stdin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-slate-50 disabled:opacity-50"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveIoTab("output");
              onRun();
            }}
            disabled={running || !code.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {running ? "Running..." : runLabel}
          </button>
        </div>
      </div>

      {/* Monaco Editor */}
      <div className="border-b border-[#E2E8F0]">
        <Editor
          height={editorHeight}
          language={language}
          value={code}
          onChange={(val) => onCodeChange(val ?? "")}
          theme="vs-light"
          options={{
            lineNumbers: "on",
            autoIndent: "full",
            minimap: { enabled: false },
            fontSize: 14,
            tabSize: 4,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            readOnly,
            wordWrap: "on",
            padding: { top: 12, bottom: 12 },
          }}
        />
      </div>

      {/* Input / Output Tabs */}
      <div className="flex flex-col bg-[#F8FAFC]">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveIoTab("output")}
              className={cn(
                "border-b-2 py-2.5 text-xs font-semibold transition",
                activeIoTab === "output"
                  ? "border-[#0F2942] text-[#0F2942]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              Output &amp; Errors
            </button>
            <button
              type="button"
              onClick={() => setActiveIoTab("stdin")}
              className={cn(
                "border-b-2 py-2.5 text-xs font-semibold transition",
                activeIoTab === "stdin"
                  ? "border-[#0F2942] text-[#0F2942]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              )}
            >
              Custom Input (stdin)
            </button>
          </div>
          {typeof result?.passed_tests === "number" && typeof result?.total_tests === "number" ? (
            <span className="text-xs font-semibold text-[#334155]">
              Tests: {result.passed_tests} / {result.total_tests}
            </span>
          ) : null}
        </div>

        {activeIoTab === "stdin" ? (
          <div className="p-4">
            <label htmlFor="custom-stdin" className="mb-1.5 block text-xs font-medium text-[#475569]">
              Standard Input (passed to program stdin)
            </label>
            <textarea
              id="custom-stdin"
              rows={4}
              value={stdin}
              onChange={(e) => onStdinChange(e.target.value)}
              placeholder="Enter custom input lines here..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 font-mono text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        ) : (
          <div className="space-y-3 p-4">
            {errorMessage ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorMessage}
              </div>
            ) : null}

            {!result && !errorMessage ? (
              <div className="flex items-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-xs text-[#64748B]">
                <Terminal className="h-4 w-4 shrink-0" />
                <span>Click &quot;{runLabel}&quot; to execute your code and view output here.</span>
              </div>
            ) : null}

            {hasCompileError ? (
              <div className="overflow-hidden rounded-lg border border-amber-200 bg-amber-50">
                <div className="border-b border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  Compile Output
                </div>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs text-amber-950">
                  {result?.compile_output}
                </pre>
              </div>
            ) : null}

            {hasRuntimeError ? (
              <div className="overflow-hidden rounded-lg border border-rose-200 bg-rose-50">
                <div className="border-b border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-800">
                  Runtime Error (stderr)
                </div>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs text-rose-950">
                  {result?.stderr}
                </pre>
              </div>
            ) : null}

            {result && !hasCompileError ? (
              <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#475569]">
                  Standard Output (stdout)
                </div>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs text-[#0F172A]">
                  {hasStdout ? result.stdout : "(no output)"}
                </pre>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
