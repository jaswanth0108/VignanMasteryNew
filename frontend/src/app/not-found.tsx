import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Page Not Found (404)",
  description: "The requested page could not be found on Vignan Mastery 2.0.",
};

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col bg-[#F8FAFC]">
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <p className="font-mono text-sm font-semibold uppercase tracking-wider text-[#1E3A8A]">
          Error 404
        </p>
        <h1 className="mt-2 text-3xl font-bold text-[#0F2942]">
          Page Not Found
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
          The page you requested does not exist or has been moved. Check the URL or return to
          the institutional portal home page.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          >
            Back to Home
          </Link>
          <Link
            href="/login"
            className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#0F2942] hover:bg-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          >
            Portal Sign In
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
