import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  GraduationCap,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { BackendHealthStatus } from "@/components/BackendHealthStatus";
import { LogoPlaceholder } from "@/components/LogoPlaceholder";
import { SiteFooter } from "@/components/SiteFooter";
import {
  DESIGN_TOKENS,
  PORTAL_ROLES,
  type PortalRoleConfig,
} from "@/lib/design-tokens";

export const metadata: Metadata = {
  title: "Home | Vignan Mastery 2.0",
  description:
    "Select your institutional role portal to access Vignan's Institute of Information Technology (Autonomous) ERP, Attendance, Coding Labs, and Online Examinations.",
};

const ROLE_ICONS: Record<PortalRoleConfig["id"], typeof GraduationCap> = {
  student: GraduationCap,
  teacher: BookOpen,
  hod: Building2,
  principal: UserCheck,
  admin: ShieldCheck,
};

export default function HomePage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <div className="border-b border-[#E2E8F0] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link href="/" className="shrink-0" aria-label="VIIT Home">
              <LogoPlaceholder />
            </Link>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
                {DESIGN_TOKENS.institution.name}
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-[#0F2942] sm:text-2xl">
                {DESIGN_TOKENS.institution.platformName}
              </h1>
              <p className="mt-0.5 text-sm text-[#475569]">
                Academic Management, Coding Labs &amp; Outcome Assessment Portal
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:justify-end">
            <BackendHealthStatus />
            <Link
              href="/login"
              className="inline-flex items-center rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <section aria-labelledby="portal-selection-heading">
          <div className="mb-8 max-w-2xl">
            <h2
              id="portal-selection-heading"
              className="text-xl font-semibold text-[#0F172A]"
            >
              Select Your Role Portal
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Sign in with your institutional identifier and password to access your
              department workspace, timetable, attendance, and online assessments.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PORTAL_ROLES.map((portal) => {
              const Icon = ROLE_ICONS[portal.id];
              return (
                <Link
                  key={portal.id}
                  href={portal.href}
                  className="group flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm transition-colors hover:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:ring-offset-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0] transition-colors group-hover:bg-[#0F2942] group-hover:text-white">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
                        {portal.identifierLabel}
                      </span>
                    </div>

                    <h3 className="mt-4 text-lg font-semibold text-[#0F172A] group-hover:text-[#1E3A8A]">
                      {portal.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      {portal.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-[#E2E8F0] pt-4 text-xs">
                    <span className="font-mono text-[#475569]">
                      e.g. {portal.identifierExample}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A]">
                      <span>Continue</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
