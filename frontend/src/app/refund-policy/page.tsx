import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Refund Policy",
  description:
    "Institutional Refund Policy for Vignan Mastery 2.0 and Vignan's Institute of Information Technology (Autonomous) online services.",
};

export default function RefundPolicyPage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F2942] sm:text-3xl">
            Refund Policy
          </h1>
          <p className="mt-2 text-xs text-[#64748B]">
            Effective Date: December 2026 | Vignan&apos;s Institute of Information Technology (Autonomous)
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#0F172A]">
            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">1. No Direct Portal Payments</h2>
              <p className="mt-1 text-[#475569]">
                Vignan Mastery 2.0 is an internal academic ERP and examination platform provided to
                enrolled students and staff at no separate portal subscription charge. No online
                card or UPI payments are processed directly inside this portal.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">2. Institutional Tuition &amp; Examination Fees</h2>
              <p className="mt-1 text-[#475569]">
                Any tuition, examination, revaluation, or supplementary fee payments are governed by
                the official fee and refund regulations of Vignan&apos;s Institute of Information
                Technology (Autonomous) and the Andhra Pradesh State Council of Higher Education
                (APSCHE) / JNTUGV norms.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">3. Fee Refund Requests</h2>
              <p className="mt-1 text-[#475569]">
                For duplicate payment adjustments or approved institutional refunds, contact the
                Accounts &amp; Examination Cell at{" "}
                <a href="mailto:vignaniit@yahoo.com" className="font-medium text-[#1E3A8A] underline">
                  vignaniit@yahoo.com
                </a>{" "}
                or call{" "}
                <a href="tel:+919133300359" className="font-medium text-[#1E3A8A] underline">
                  +91 91333 00359
                </a>
                .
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
