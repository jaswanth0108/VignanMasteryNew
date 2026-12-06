import { AlertCircle } from "lucide-react";
import { DESIGN_TOKENS } from "@/lib/design-tokens";

export function DemoBanner() {
  return (
    <div
      role="status"
      aria-label="Demo environment notice"
      className="w-full border-b border-[#1E3A8A] bg-[#0F2942] px-4 py-2 text-center text-xs font-medium tracking-wide text-white sm:text-sm"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-sky-200" aria-hidden="true" />
        <span>{DESIGN_TOKENS.institution.demoBannerText}</span>
      </div>
    </div>
  );
}
