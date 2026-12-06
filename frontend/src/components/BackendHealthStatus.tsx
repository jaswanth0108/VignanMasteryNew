"use client";

import { useEffect, useState } from "react";
import { Activity, ExternalLink } from "lucide-react";

type HealthState = "checking" | "online" | "offline";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export function BackendHealthStatus() {
  const [status, setStatus] = useState<HealthState>("checking");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/health/`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!active) return;
        setStatus(res.ok ? "online" : "offline");
      } catch {
        if (!active) return;
        setStatus("offline");
      }
    }

    checkHealth();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const badgeStyle =
    status === "online"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : status === "offline"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]";

  const statusLabel =
    status === "online"
      ? "Backend API: Online"
      : status === "offline"
        ? "Backend API: Offline (Start Django server)"
        : "Backend API: Checking...";

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${badgeStyle}`}
      >
        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{statusLabel}</span>
      </span>
      <a
        href={`${API_BASE_URL}/api/health/`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-mono text-[#1E3A8A] underline-offset-4 hover:underline"
      >
        <span>/api/health/</span>
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </div>
  );
}
