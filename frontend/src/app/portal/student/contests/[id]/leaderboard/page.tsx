"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Medal,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  rank: number;
  student_id?: number;
  display_name?: string;
  full_name?: string;
  reg_no?: string;
  total_score: number;
  coding_score?: number;
  coding_marks?: number;
  mcq_score?: number;
  mcq_marks?: number;
  submitted_at?: string | null;
  is_me?: boolean;
}

interface LeaderboardResponse {
  exam_id?: number;
  exam_title?: string;
  title?: string;
  tie_break_policy?: string;
  entries?: LeaderboardEntry[];
  leaderboard?: LeaderboardEntry[];
  results?: LeaderboardEntry[];
}

export default function ContestLeaderboardPage() {
  const params = useParams<{ id: string }>();
  const contestId = params.id;

  const [title, setTitle] = useState("Contest Leaderboard");
  const [tieBreakNote, setTieBreakNote] = useState<string | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<LeaderboardResponse | LeaderboardEntry[]>(
        `/api/exams/${contestId}/leaderboard/`
      );
      if (Array.isArray(data)) {
        setEntries(data);
      } else {
        setTitle(data.exam_title || data.title || "Contest Leaderboard");
        setTieBreakNote(data.tie_break_policy || null);
        setEntries(data.entries || data.leaderboard || data.results || []);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Leaderboard is not available yet."
      );
    } finally {
      setLoading(false);
    }
  }, [contestId]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  return (
    <PortalShell
      requiredRole="STUDENT"
      title={title}
      subtitle="Post-contest standings ranked by total score and tie-break policy"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/portal/student/contests"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Contests
          </Link>

          <button
            type="button"
            onClick={loadLeaderboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Refresh
          </button>
        </div>

        {tieBreakNote && (
          <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#64748B]">
            Tie-break policy: <span className="font-medium text-[#0F172A]">{tieBreakNote}</span>
          </div>
        )}

        {error ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
            <AlertCircle className="mx-auto h-9 w-9 text-amber-700" />
            <h2 className="mt-2 text-base font-semibold text-amber-950">
              Leaderboard Unavailable
            </h2>
            <p className="mt-1 text-sm text-amber-800">{error}</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-16 text-sm text-[#64748B]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0F2942]" />
            Loading contest standings...
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center">
            <Trophy className="mx-auto h-10 w-10 text-amber-500" />
            <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
              No ranked submissions yet
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              Standings will appear once participant submissions are evaluated.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="px-5 py-3.5">Rank</th>
                    <th className="px-5 py-3.5">Display Name</th>
                    <th className="px-5 py-3.5 text-right">Total Score</th>
                    <th className="px-5 py-3.5 text-right">Coding Marks</th>
                    <th className="px-5 py-3.5 text-right">MCQ Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {entries.map((row, idx) => {
                    const rank = row.rank ?? idx + 1;
                    const displayName =
                      row.display_name || row.full_name || row.reg_no || `Participant ${rank}`;
                    const codingMarks = row.coding_marks ?? row.coding_score ?? 0;
                    const mcqMarks = row.mcq_marks ?? row.mcq_score ?? 0;

                    return (
                      <tr
                        key={`${rank}-${displayName}-${idx}`}
                        className={cn(
                          "transition hover:bg-[#F8FAFC]",
                          row.is_me && "bg-blue-50/60 font-medium"
                        )}
                      >
                        <td className="px-5 py-3.5 font-semibold text-[#0F172A]">
                          <span className="inline-flex items-center gap-1.5">
                            {rank === 1 ? (
                              <Trophy className="h-4 w-4 text-amber-500" />
                            ) : rank === 2 ? (
                              <Medal className="h-4 w-4 text-slate-400" />
                            ) : rank === 3 ? (
                              <Medal className="h-4 w-4 text-amber-700" />
                            ) : null}
                            #{rank}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-[#0F172A]">
                          <div className="flex items-center gap-2">
                            <span>{displayName}</span>
                            {row.reg_no && row.display_name && (
                              <span className="text-xs text-[#64748B]">({row.reg_no})</span>
                            )}
                            {row.is_me && (
                              <span className="rounded bg-[#0F2942] px-2 py-0.5 text-[10px] font-semibold text-white">
                                YOU
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-bold text-[#0F2942]">
                          {row.total_score}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#0F172A]">
                          {codingMarks}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#0F172A]">
                          {mcqMarks}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}
