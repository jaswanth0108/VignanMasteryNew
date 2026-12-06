"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Bell,
  CheckCheck,
  CircleDot,
  MailOpen,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

interface NotificationItem {
  id: number;
  title: string;
  body: string;
  link?: string | null;
  is_read: boolean;
  created_at: string;
}

function unwrapNotifications(
  res: NotificationItem[] | { results?: NotificationItem[] } | null | undefined
): NotificationItem[] {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.results)) return res.results;
  return [];
}

export default function NotificationsCenterPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<"ALL" | "UNREAD" | "READ">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter === "UNREAD") params.set("is_read", "false");
      if (filter === "READ") params.set("is_read", "true");
      const query = params.toString();
      const url = query ? `/api/notifications/?${query}` : "/api/notifications/";
      const res = await apiGet<NotificationItem[] | { results?: NotificationItem[] }>(url);
      setNotifications(unwrapNotifications(res));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(id: number) {
    setBusyId(id);
    setError(null);
    try {
      await apiPost<NotificationItem>(`/api/notifications/${id}/mark-read/`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to mark notification as read."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setError(null);
    try {
      await apiPost<{ updated?: number }>("/api/notifications/mark-all-read/");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to mark all notifications as read."
      );
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <PortalShell
      title="Notification Center"
      subtitle="Stay updated on announcements, schedules, exams, and institutional alerts"
    >
      <div className="space-y-6">
        {/* Top Control Bar */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0]">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">
                All Notifications
              </h2>
              <p className="text-xs text-[#64748B]">
                {unreadCount > 0
                  ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"} in current view`
                  : "All caught up"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(["ALL", "UNREAD", "READ"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={cn(
                    "rounded px-3 py-1.5 text-xs font-semibold transition-colors",
                    filter === tab
                      ? "bg-[#0F2942] text-white"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  )}
                >
                  {tab === "ALL" ? "All" : tab === "UNREAD" ? "Unread" : "Read"}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={markingAll || unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#0F2942] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>{markingAll ? "Marking..." : "Mark All Read"}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Notifications List */}
        {loading ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
            Loading notifications...
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
            No notifications found.
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <article
                  key={item.id}
                  className={cn(
                    "rounded-lg border p-4 shadow-sm transition-colors",
                    item.is_read
                      ? "border-[#E2E8F0] bg-[#FFFFFF]"
                      : "border-blue-200 bg-blue-50/40"
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {!item.is_read ? (
                          <CircleDot
                            className="h-4 w-4 shrink-0 text-[#1E3A8A]"
                            aria-label="Unread"
                          />
                        ) : (
                          <MailOpen
                            className="h-4 w-4 shrink-0 text-[#64748B]"
                            aria-label="Read"
                          />
                        )}
                        <h3
                          className={cn(
                            "text-sm",
                            item.is_read
                              ? "font-semibold text-[#0F172A]"
                              : "font-bold text-[#0F2942]"
                          )}
                        >
                          {item.title}
                        </h3>
                        {!item.is_read && (
                          <span className="rounded bg-[#1E3A8A] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
                            New
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[#0F172A]">{item.body}</p>
                      <p className="text-xs text-[#64748B]">
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.link && (
                        <Link
                          href={item.link}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-[#F8FAFC]"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                      {!item.is_read && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkRead(item.id)}
                          className="rounded-md bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                        >
                          {isBusy ? "Saving..." : "Mark Read"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
