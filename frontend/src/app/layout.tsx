import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "VIGNAN MASTERY 2.0", description: "College ERP and examination platform demo" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
