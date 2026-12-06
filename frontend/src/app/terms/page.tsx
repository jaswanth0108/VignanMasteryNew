import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description:
    "Terms and Conditions governing institutional access, academic integrity, and online examinations on Vignan Mastery 2.0.",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F2942] sm:text-3xl">
            Terms and Conditions
          </h1>
          <p className="mt-2 text-xs text-[#64748B]">
            Effective Date: December 2026 | Vignan&apos;s Institute of Information Technology (Autonomous)
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#0F172A]">
            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">1. Authorized Institutional Use</h2>
              <p className="mt-1 text-[#475569]">
                Access to Vignan Mastery 2.0 is restricted to authorized students, faculty, Heads of
                Department, the Principal, and designated administrators of Vignan&apos;s Institute
                of Information Technology (Autonomous). Account credentials must not be shared.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">2. Online Examination &amp; Code Execution Integrity</h2>
              <p className="mt-1 text-[#475569]">
                During proctored online exams, leaving fullscreen mode, switching tabs, or attempting
                unauthorized code execution outside the isolated Judge0 sandbox is logged and may
                trigger automatic submission in accordance with institutional examination rules.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">3. Role-Based Access &amp; Prohibited Actions</h2>
              <p className="mt-1 text-[#475569]">
                Users must only access records permitted by their assigned role. Attempting to bypass
                authentication, scrape protected endpoints, or tamper with exam timers or grades is
                strictly prohibited and subject to disciplinary action.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">4. Availability &amp; Updates</h2>
              <p className="mt-1 text-[#475569]">
                The institution reserves the right to schedule maintenance windows and update these
                terms as academic policies evolve.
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
