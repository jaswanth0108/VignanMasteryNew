import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Cookie Policy",
  description:
    "Cookie Policy for Vignan Mastery 2.0 detailing strictly necessary session cookies and local storage usage.",
};

export default function CookiePolicyPage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F2942] sm:text-3xl">
            Cookie Policy
          </h1>
          <p className="mt-2 text-xs text-[#64748B]">
            Effective Date: December 2026 | Vignan&apos;s Institute of Information Technology (Autonomous)
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#0F172A]">
            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">1. Strictly Necessary Cookies &amp; Storage</h2>
              <p className="mt-1 text-[#475569]">
                Vignan Mastery 2.0 uses strictly necessary authentication tokens, CSRF protections,
                and local browser storage solely to keep you signed in securely, preserve exam
                autosave state, and remember your cookie notice acknowledgment.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">2. No Marketing or Cross-Site Tracking</h2>
              <p className="mt-1 text-[#475569]">
                We do not set advertising, behavioral profiling, or third-party social media cookies.
                Because only essential functional storage is used, rejecting non-essential cookies
                never restricts access to academic services.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">3. Managing Browser Storage</h2>
              <p className="mt-1 text-[#475569]">
                You can clear cookies and site data at any time through your browser settings; doing
                so will sign you out of active portal sessions.
              </p>
            </section>
          </div>

          <div className="mt-8 border-t border-[#E2E8F0] pt-4">
            <Link href="/" className="text-sm font-semibold text-[#1E3A8A] hover:underline">
              Back to Home
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
