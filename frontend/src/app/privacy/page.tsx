import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for Vignan Mastery 2.0 at Vignan's Institute of Information Technology (Autonomous), explaining what institutional data is collected and how it is protected.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F2942] sm:text-3xl">
            Privacy Policy
          </h1>
          <p className="mt-2 text-xs text-[#64748B]">
            Effective Date: December 2026 | Vignan&apos;s Institute of Information Technology (Autonomous)
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#0F172A]">
            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">1. Data Minimization &amp; Purpose</h2>
              <p className="mt-1 text-[#475569]">
                Vignan Mastery 2.0 collects only the minimum institutional information required to
                provide academic ERP services, attendance tracking, online examinations, coding
                evaluations, and official academic reporting. We do not sell, rent, or trade
                student or faculty data to third parties.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">2. Information Collected</h2>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-[#475569]">
                <li>Institutional identifiers (Registration Number, Employee ID, or Admin Code), name, department, and academic section/semester.</li>
                <li>Academic records: attendance logs, examination responses, coding submissions, and published results.</li>
                <li>Security &amp; integrity logs: login timestamps, session identifiers, and examination proctoring events (such as fullscreen exit counts) to maintain exam fairness.</li>
                <li>Voluntary feedback submissions (anonymous feedback does not store student identity).</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">3. No Third-Party Ad Tracking</h2>
              <p className="mt-1 text-[#475569]">
                This platform does not embed third-party advertising networks, behavioral tracking
                pixels, or external marketing analytics. All core API traffic stays within the
                institution&apos;s controlled backend infrastructure.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">4. Data Retention &amp; Rights</h2>
              <p className="mt-1 text-[#475569]">
                Academic and examination records are retained according to university and UGC
                autonomous examination guidelines. Students and staff may request correction of
                inaccurate profile records through the institutional administration office.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-[#0F2942]">5. Contact</h2>
              <p className="mt-1 text-[#475569]">
                For privacy inquiries, contact{" "}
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
