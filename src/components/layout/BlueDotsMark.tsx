import { cn } from "@/lib/utils";

const LOGO_SRC = "/brand/blue-dots-logo.png";

/**
 * Official Blue Dots wordmark, served from public/brand (never hotlinked).
 * The wordmark is dark navy, so it sits on a light plate that stays readable in dark mode.
 */
export function BlueDotsMark({
  className,
  caption = true,
}: {
  className?: string;
  caption?: boolean;
}) {
  return (
    <div className={cn("bd-logo-plate", className)}>
      <img
        src={LOGO_SRC}
        alt="Blue Dots"
        width={885}
        height={284}
        className="block h-auto w-full"
      />
      {caption && <span className="bd-logo-caption">Operation Rozgar</span>}
    </div>
  );
}
