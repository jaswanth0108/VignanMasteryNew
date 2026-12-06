"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const COOKIE_CONSENT_KEY = "vignan_cookie_consent_v1";

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COOKIE_CONSENT_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  function acceptCookies(choice: "essential" | "acknowledged") {
    try {
      window.localStorage.setItem(
        COOKIE_CONSENT_KEY,
        JSON.stringify({ choice, timestamp: new Date().toISOString() })
      );
    } catch {
      // Ignore storage errors in restricted environments
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <aside
      role="region"
      aria-label="Cookie and session storage notice"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-md border border-[#CBD5E1] bg-[#FFFFFF] p-4 shadow-lg"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-[#0F172A]">
          This platform uses strictly necessary session cookies and local storage solely for
          institutional authentication, exam security, and accessibility preferences. We do not use
          third-party advertising trackers. Read our{" "}
          <Link href="/cookies" className="font-semibold text-[#1E3A8A] underline">
            Cookie Policy
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="font-semibold text-[#1E3A8A] underline">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => acceptCookies("essential")}
            className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={() => acceptCookies("acknowledged")}
            className="rounded-md bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          >
            Accept
          </button>
        </div>
      </div>
    </aside>
  );
}
