import Link from "next/link";
import Image from "next/image";

export function SiteFooter() {
  const year = 2026;

  return (
    <footer className="border-t border-[#E2E8F0] bg-[#FFFFFF] py-8 text-xs text-[#64748B]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 font-semibold text-[#0F2942] hover:text-[#1E3A8A]"
            >
              <Image
                src="/images/vignan-logo.png"
                alt="Vignan's Institute of Information Technology logo"
                width={32}
                height={32}
                className="h-8 w-8 rounded object-contain"
              />
              <span>Vignan&apos;s Institute of Information Technology (Autonomous)</span>
            </Link>
            <p className="mt-2 leading-relaxed">
              Beside VESZ, Duvvada, Vadalapudi Post, Gajuwaka, Visakhapatnam - 530049, Andhra Pradesh, India.
            </p>
          </div>

          <div>
            <p className="font-semibold uppercase tracking-wider text-[#0F2942]">
              Official Contact
            </p>
            <ul className="mt-2 space-y-1.5">
              <li>
                Phone:{" "}
                <a
                  href="tel:+919133300359"
                  className="font-medium text-[#0F2942] hover:text-[#1E3A8A] hover:underline"
                >
                  +91 91333 00359
                </a>
                {" / "}
                <a
                  href="tel:+919866399930"
                  className="font-medium text-[#0F2942] hover:text-[#1E3A8A] hover:underline"
                >
                  +91 98663 99930
                </a>
              </li>
              <li>
                Principal Office:{" "}
                <a
                  href="tel:+918912517111"
                  className="font-medium text-[#0F2942] hover:text-[#1E3A8A] hover:underline"
                >
                  +91 891-2517111
                </a>
              </li>
              <li>
                Email:{" "}
                <a
                  href="mailto:vignaniit@yahoo.com"
                  className="font-medium text-[#0F2942] hover:text-[#1E3A8A] hover:underline"
                >
                  vignaniit@yahoo.com
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="font-semibold uppercase tracking-wider text-[#0F2942]">
              Policies &amp; Navigation
            </p>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
              <li>
                <Link href="/login" className="hover:text-[#1E3A8A] hover:underline">
                  Portal Sign In
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-[#1E3A8A] hover:underline">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[#1E3A8A] hover:underline">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link href="/cookies" className="hover:text-[#1E3A8A] hover:underline">
                  Cookie Policy
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-[#1E3A8A] hover:underline">
                  Refund Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-start justify-between gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:items-center">
          <p>
            &copy; {year} Vignan&apos;s Institute of Information Technology (Autonomous). All rights reserved.
          </p>
          <p>Vignan Mastery 2.0 Academic &amp; Examination Platform</p>
        </div>
      </div>
    </footer>
  );
}
