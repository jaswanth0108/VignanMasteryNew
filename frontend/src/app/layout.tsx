import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { CookieConsent } from "@/components/CookieConsent";
import { DemoBanner } from "@/components/DemoBanner";
import { FixedCollegeHeader } from "@/components/FixedCollegeHeader";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Vignan Mastery 2.0 | Vignan's Institute of Information Technology (Autonomous)",
    template: "%s | Vignan Mastery 2.0",
  },
  description:
    "Unified Academic ERP, Attendance, Coding Labs, and Online Examination Platform for Vignan's Institute of Information Technology (Autonomous), Duvvada, Visakhapatnam.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png" },
    ],
    apple: "/images/vignan-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} overflow-x-hidden`}>
      <body className="min-h-screen overflow-x-hidden bg-[#FFFFFF] font-sans text-[#0F172A] antialiased">
        <FixedCollegeHeader />
        <DemoBanner />
        {children}
        <CookieConsent />
      </body>
    </html>
  );
}
