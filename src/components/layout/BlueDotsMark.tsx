import { cn } from "@/lib/utils";

const LOGO_SRC = "/brand/blue-dots-logo.png";
const LOGO_DARK_SRC = "/brand/blue-dots-logo-dark.png";

/**
 * Official Blue Dots wordmark, served from public/brand (never hotlinked).
 * Navy-text version in light mode, white-text version in dark mode; no background plate.
 */
export function BlueDotsMark({
  className,
  caption = true,
}: {
  className?: string;
  caption?: boolean;
}) {
  return (
    <div className={cn("flex w-full flex-col items-center gap-1.5", className)}>
      <img src={LOGO_SRC} alt="Blue Dots" width={885} height={284} className="block h-auto w-full dark:hidden" />
      <img src={LOGO_DARK_SRC} alt="Blue Dots" width={885} height={284} className="hidden h-auto w-full dark:block" />
      {caption && <span className="bd-logo-caption">Operation Rozgar</span>}
    </div>
  );
}
