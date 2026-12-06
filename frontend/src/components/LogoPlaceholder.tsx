import Image from "next/image";
import { cn } from "@/lib/utils";

interface LogoPlaceholderProps {
  className?: string;
}

/**
 * Official Vignan Institute of Information Technology (Autonomous) crest logo.
 */
export function LogoPlaceholder({ className }: LogoPlaceholderProps) {
  return (
    <div
      className={cn(
        "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-[#FFFFFF] p-1",
        className
      )}
    >
      <Image
        src="/images/vignan-logo.png"
        alt="Vignan's Institute of Information Technology (Autonomous) Logo"
        width={64}
        height={64}
        className="h-full w-full object-contain"
      />
    </div>
  );
}
