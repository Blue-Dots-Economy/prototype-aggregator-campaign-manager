import { cn } from "@/lib/utils";

const LOGO_SRC = "/brand/blue-dots-logo.png";
const LOGO_DARK_SRC = "/brand/blue-dots-logo-dark.png";

/**
 * Official Blue Dots wordmark, served from public/brand (never hotlinked).
 * Pilot login: navy-text logo in light mode, white-text in dark mode, no plate.
 * Every other login (and the sign-in page) keeps the previous look: navy logo on a light plate (styles.css).
 */
export function BlueDotsMark({
  className,
  caption = true,
}: {
  className?: string;
  caption?: boolean;
}) {
  return (
    <div className={cn("bd-logo-plate flex w-full flex-col items-center gap-1.5", className)}>
      <img src={LOGO_SRC} alt="Blue Dots" width={885} height={284} className="bd-logo-light block h-auto w-full dark:hidden" />
      <img src={LOGO_DARK_SRC} alt="Blue Dots" width={885} height={284} className="bd-logo-dark hidden h-auto w-full dark:block" />
      {caption && <span className="bd-logo-caption">Operation Rozgar</span>}
    </div>
  );
}
