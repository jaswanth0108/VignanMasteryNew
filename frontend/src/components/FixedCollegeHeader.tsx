import Image from "next/image";
import Link from "next/link";
import { Phone, Mail } from "lucide-react";

/**
 * Fixed institutional header displayed across every page.
 * Renders the official Vignan's Institute of Information Technology (Autonomous) banner,
 * clickable back to the home page, along with accessible clickable contact links.
 */
export function FixedCollegeHeader() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-3 py-2 sm:flex-row sm:px-6 lg:px-8">
        <Link
          href="/"
          className="block max-w-full shrink-0 rounded focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          aria-label="Vignan's Institute of Information Technology (Autonomous) - Go to Home"
        >
          <Image
            src="/images/vignan-header.webp"
            alt="Vignan's Institute of Information Technology (Autonomous), Duvvada, Visakhapatnam - NAAC A+, NBA, UGC Autonomous, NIRF 2025, IIC"
            width={1024}
            height={153}
            priority
            className="h-auto max-h-14 w-auto max-w-full object-contain sm:max-h-16"
          />
        </Link>

        <div className="hidden items-center gap-4 text-xs text-[#0F2942] md:flex">
          <a
            href="tel:+919133300359"
            className="inline-flex items-center gap-1.5 font-medium hover:text-[#1E3A8A] hover:underline"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+91 91333 00359</span>
          </a>
          <a
            href="mailto:vignaniit@yahoo.com"
            className="inline-flex items-center gap-1.5 font-medium hover:text-[#1E3A8A] hover:underline"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            <span>vignaniit@yahoo.com</span>
          </a>
        </div>
      </div>
    </header>
  );
}
