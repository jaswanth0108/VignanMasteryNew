"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  HardDrive,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

interface SystemConfigData {
  id: number;
  demo_mode: boolean;
  leaderboard_tie_break: string;
  leaderboard_display_policy: string;
  enable_ocr: boolean;
  attendance_provider: string;
  college_name: string;
  updated_at: string;
}

interface DetailedHealthData {
  status: "ok" | "degraded" | string;
  timestamp: string;
  db: {
    status: string;
    engine: string;
  };
  system_config: {
    demo_mode: boolean;
    enable_ocr: boolean;
    attendance_provider: string;
    leaderboard_tie_break: string;
    leaderboard_display_policy: string;
    college_name: string;
  };
  judge0: {
    mode: string;
    url: string;
    auth_configured: boolean;
  };
  code_submissions: {
    queued: number;
    running: number;
    accepted: number;
    error: number;
    wrong_answer: number;
    total: number;
  };
  exam_attempts: {
    active: number;
  };
  email_delivery: {
    queued: number;
    sent: number;
    failed: number;
    total: number;
  };
}

interface BackupSnapshot {
  timestamp: string;
  db_engine: string;
  counts: {
    users: number;
    departments: number;
    exams: number;
    questions: number;
  };
  status: string;
}

export default function AdminSystemPage() {
  const [config, setConfig] = useState<SystemConfigData | null>(null);
  const [health, setHealth] = useState<DetailedHealthData | null>(null);
  const [backupSnapshot, setBackupSnapshot] = useState<BackupSnapshot | null>(null);
  const [triggeringBackup, setTriggeringBackup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Form state
  const [collegeName, setCollegeName] = useState("");
  const [demoMode, setDemoMode] = useState(true);
  const [tieBreak, setTieBreak] = useState("earliest_submission");
  const [displayPolicy, setDisplayPolicy] = useState("top_10_plus_self");
  const [enableOcr, setEnableOcr] = useState(false);
  const [attendanceProvider, setAttendanceProvider] = useState("demo");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, healthRes] = await Promise.all([
        apiGet<SystemConfigData>("/api/institution/config/"),
        apiGet<DetailedHealthData>("/api/institution/health/detailed/").catch(() => null),
      ]);
      setConfig(cfgRes);
      setCollegeName(cfgRes.college_name);
      setDemoMode(cfgRes.demo_mode);
      setTieBreak(cfgRes.leaderboard_tie_break);
      setDisplayPolicy(cfgRes.leaderboard_display_policy);
      setEnableOcr(cfgRes.enable_ocr);
      setAttendanceProvider(cfgRes.attendance_provider);
      setHealth(healthRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load system configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const updated = await apiPatch<SystemConfigData>("/api/institution/config/", {
        college_name: collegeName.trim(),
        demo_mode: demoMode,
        leaderboard_tie_break: tieBreak,
        leaderboard_display_policy: displayPolicy,
        enable_ocr: enableOcr,
        attendance_provider: attendanceProvider,
      });
      setConfig(updated);
      setSavedMsg("System configuration saved and logged to audit trail.");
      const refreshedHealth = await apiGet<DetailedHealthData>(
        "/api/institution/health/detailed/"
      ).catch(() => null);
      if (refreshedHealth) setHealth(refreshedHealth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update system configuration.");
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerBackup = async () => {
    setTriggeringBackup(true);
    setError(null);
    try {
      const snapshot = await apiPost<BackupSnapshot>("/api/institution/backup/trigger/");
      setBackupSnapshot(snapshot);
      setSavedMsg("Backup snapshot created and logged to audit trail.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to trigger backup snapshot.");
    } finally {
      setTriggeringBackup(false);
    }
  };

  return (
    <PortalShell
      requiredRole="ADMIN"
      title="System Configuration & Health"
      subtitle="Manage institutional runtime policies, feature flags, and monitor service health"
    >
      <div className="space-y-6">
        {savedMsg && (
          <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{savedMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSavedMsg(null)}
              className="text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Service Health Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Database &amp; API Health
              </p>
              <Activity
                className={cn(
                  "h-4 w-4",
                  health?.status === "ok" ? "text-emerald-600" : "text-amber-600"
                )}
              />
            </div>
            <p className="mt-1 text-lg font-bold text-[#0F2942]">
              {health ? (health.status === "ok" ? "Operational (OK)" : "Degraded") : "Checking..."}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#64748B]">
              DB: {health?.db.status ?? "—"} ({health?.db.engine ?? "—"})
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Judge0 &amp; Runtime Mode
              </p>
              <Server className="h-4 w-4 text-[#1E3A8A]" />
            </div>
            <p className="mt-1 text-lg font-bold text-[#0F2942]">
              {health?.judge0.mode ? `Judge0: ${health.judge0.mode}` : demoMode ? "Demo Mode" : "Production"}
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Auth: <strong className="font-mono">{health?.judge0.auth_configured ? "configured" : "none"}</strong>
              {" · "}Attendance: <strong className="font-mono">{attendanceProvider}</strong>
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Active Exam Attempts
              </p>
              <Database className="h-4 w-4 text-[#0F2942]" />
            </div>
            <p className="mt-1 text-lg font-bold text-[#0F2942]">
              {health ? health.exam_attempts.active : "—"} Active
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Last health check:{" "}
              {health?.timestamp ? new Date(health.timestamp).toLocaleTimeString() : "—"}
            </p>
          </div>
        </div>

        {/* Compiler Queue & Email Delivery Telemetry */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#0F2942]" />
                <h2 className="text-sm font-bold text-[#0F2942]">Compiler Queue (CodeSubmission)</h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-[#0F2942]">
                Total: {health?.code_submissions.total ?? 0}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Queued</p>
                <p className="mt-0.5 text-lg font-bold text-amber-700">
                  {health?.code_submissions.queued ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Running</p>
                <p className="mt-0.5 text-lg font-bold text-blue-700">
                  {health?.code_submissions.running ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Accepted</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-700">
                  {health?.code_submissions.accepted ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Wrong Ans</p>
                <p className="mt-0.5 text-lg font-bold text-slate-700">
                  {health?.code_submissions.wrong_answer ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Error</p>
                <p className="mt-0.5 text-lg font-bold text-rose-700">
                  {health?.code_submissions.error ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#0F2942]" />
                <h2 className="text-sm font-bold text-[#0F2942]">Email Delivery Logs</h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-[#0F2942]">
                Total: {health?.email_delivery.total ?? 0}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Queued</p>
                <p className="mt-0.5 text-lg font-bold text-amber-700">
                  {health?.email_delivery.queued ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Sent</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-700">
                  {health?.email_delivery.sent ?? 0}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Failed</p>
                <p className="mt-0.5 text-lg font-bold text-rose-700">
                  {health?.email_delivery.failed ?? 0}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* SystemConfig Form */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">
                Institutional SystemConfig
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Last updated:{" "}
                {config?.updated_at
                  ? new Date(config.updated_at).toLocaleString()
                  : "—"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading configuration...
            </div>
          ) : (
            <form onSubmit={handleSave} className="mt-5 space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Institution / College Name
                </label>
                <input
                  type="text"
                  required
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Leaderboard Tie-Break Policy
                  </label>
                  <select
                    value={tieBreak}
                    onChange={(e) => setTieBreak(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="earliest_submission">
                      Earliest Submission Time (Default)
                    </option>
                    <option value="fastest_completion">Fastest Total Completion Time</option>
                    <option value="lowest_violations">Lowest Proctoring Violations</option>
                    <option value="shared_rank">Shared Rank (Tie Allowed)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Leaderboard Display Policy
                  </label>
                  <select
                    value={displayPolicy}
                    onChange={(e) => setDisplayPolicy(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="top_10_plus_self">Top 10 + Current Student (Default)</option>
                    <option value="top_25_plus_self">Top 25 + Current Student</option>
                    <option value="full_anonymized">Full Anonymized Leaderboard</option>
                    <option value="staff_only">Staff Only (Hidden from Students)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Attendance Provider
                  </label>
                  <select
                    value={attendanceProvider}
                    onChange={(e) => setAttendanceProvider(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="demo">Demo Provider (Built-in Sample Data)</option>
                    <option value="external_rest">External REST Tracker (P5)</option>
                    <option value="biometric_sync">Biometric Sync Adapter (P5)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[#E2E8F0] p-4 hover:bg-[#F8FAFC]">
                  <input
                    type="checkbox"
                    checked={demoMode}
                    onChange={(e) => setDemoMode(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942]"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-[#0F2942]">
                      Demo Mode Enabled
                    </span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">
                      Displays demo-mode banners on report cards and simulated attendance views.
                    </span>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[#E2E8F0] p-4 hover:bg-[#F8FAFC]">
                  <input
                    type="checkbox"
                    checked={enableOcr}
                    onChange={(e) => setEnableOcr(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942]"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-[#0F2942]">
                      Enable OCR Question Ingestion
                    </span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">
                      Allows image/PDF question extraction when OCR worker is configured.
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex justify-end border-t border-[#E2E8F0] pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Configuration
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Database Backup Snapshot Trigger */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-[#0F2942]" />
              <div>
                <h3 className="text-sm font-bold text-[#0F2942]">
                  Database Backup Snapshot
                </h3>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Trigger an on-demand metadata snapshot and record the event in{" "}
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F2942]">
                    <ShieldCheck className="h-3.5 w-3.5" /> Audit Logs
                  </span>
                  .
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleTriggerBackup()}
              disabled={triggeringBackup}
              className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
            >
              {triggeringBackup ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Creating Snapshot...
                </>
              ) : (
                <>
                  <Database className="h-3.5 w-3.5" />
                  Trigger Backup Snapshot
                </>
              )}
            </button>
          </div>

          {backupSnapshot && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">
                  Status: <code className="font-mono">{backupSnapshot.status}</code>
                </span>
                <span className="text-emerald-800">
                  {new Date(backupSnapshot.timestamp).toLocaleString()} &middot; Engine:{" "}
                  <code className="font-mono">{backupSnapshot.db_engine}</code>
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded border border-emerald-200 bg-white px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-[#64748B]">Users</p>
                  <p className="text-base font-bold text-[#0F2942]">
                    {backupSnapshot.counts.users}
                  </p>
                </div>
                <div className="rounded border border-emerald-200 bg-white px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Departments
                  </p>
                  <p className="text-base font-bold text-[#0F2942]">
                    {backupSnapshot.counts.departments}
                  </p>
                </div>
                <div className="rounded border border-emerald-200 bg-white px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-[#64748B]">Exams</p>
                  <p className="text-base font-bold text-[#0F2942]">
                    {backupSnapshot.counts.exams}
                  </p>
                </div>
                <div className="rounded border border-emerald-200 bg-white px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-[#64748B]">Questions</p>
                  <p className="text-base font-bold text-[#0F2942]">
                    {backupSnapshot.counts.questions}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
