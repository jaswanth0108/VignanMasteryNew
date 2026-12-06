"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet } from "@/lib/api";

interface AuditLogEntry {
  id: number;
  actor: number | null;
  actor_login_id: string | null;
  actor_full_name: string | null;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

interface PaginatedAuditResponse {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: AuditLogEntry[];
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);

  const [actorFilter, setActorFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      if (actorFilter.trim()) params.set("actor", actorFilter.trim());
      if (roleFilter) params.set("actor_role", roleFilter);
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);

      const res = await apiGet<AuditLogEntry[] | PaginatedAuditResponse>(
        `/api/audit/logs/?${params.toString()}`
      );

      if (Array.isArray(res)) {
        setLogs(res);
        setTotalCount(res.length);
        setHasNext(false);
        setHasPrev(false);
      } else {
        const results = res.results ?? [];
        setLogs(results);
        setTotalCount(res.count ?? results.length);
        setHasNext(Boolean(res.next));
        setHasPrev(Boolean(res.previous));
      }
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error ? err.message : "Failed to load audit logs."
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, actorFilter, dateFrom, dateTo, page, roleFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  function resetFilters() {
    setActorFilter("");
    setRoleFilter("");
    setActionFilter("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  return (
    <PortalShell
      requiredRole="ADMIN"
      title="Audit Logs"
      subtitle="Immutable institutional security and administrative activity trail"
    >
      <div className="space-y-5">
        {/* Filter Bar */}
        <div className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="text"
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Actor Login ID..."
            aria-label="Filter by actor"
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by actor role"
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="">All Roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="PRINCIPAL">PRINCIPAL</option>
            <option value="HOD">HOD</option>
            <option value="TEACHER">TEACHER</option>
            <option value="STUDENT">STUDENT</option>
          </select>

          <input
            type="text"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Action (e.g. LOGIN, IMPORT)..."
            aria-label="Filter by action"
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-medium text-[#0F2942] hover:bg-[#E2E8F0]/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Table */}
        <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F2942]">
              <ShieldAlert className="h-4 w-4" />
              <span>{totalCount} Audit Event(s)</span>
            </div>
            <span className="font-mono text-xs text-[#64748B]">Page {page}</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading audit trail...
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              No audit log entries match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-xs">
                <thead className="bg-[#F8FAFC] uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Actor</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                    <th className="px-4 py-3 font-semibold">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#64748B]">
                        {new Date(entry.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-[#0F2942]">
                          {entry.actor_login_id || "system"}
                        </p>
                        {entry.actor_full_name && (
                          <p className="text-[11px] text-[#64748B]">{entry.actor_full_name}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0F2942] ring-1 ring-[#E2E8F0]">
                          {entry.actor_role || "SYSTEM"}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#1E3A8A]">
                        {entry.action}
                      </td>
                      <td className="px-4 py-3 text-[#0F172A]">
                        {entry.target_type ? (
                          <span>
                            {entry.target_type}
                            {entry.target_id ? ` #${entry.target_id}` : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#64748B]">
                        {entry.ip_address || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <button
              type="button"
              disabled={!hasPrev || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="text-xs text-[#64748B]">Page {page}</span>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
