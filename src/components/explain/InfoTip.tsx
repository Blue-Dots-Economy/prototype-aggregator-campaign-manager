import { useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * (i) icon that shows what a number means. Opens on mouse hover, tap, click and Enter/Space;
 * a click pins it open until Escape or a click outside. The 36px hit area sits in a 20px slot (negative margin).
 */
export function InfoTip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const hover = (next: boolean) => (e: React.PointerEvent) => { if (e.pointerType === "mouse" && !pinned) setOpen(next); };
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setPinned(false); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`What "${label}" means`}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          // Open, never toggle shut: a mouse click lands after hover already opened it.
          onClick={(e) => { e.preventDefault(); setOpen(true); setPinned(true); }}
          className={cn(
            "group -m-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <span className="inline-flex size-5 items-center justify-center rounded-full transition-colors group-hover:bg-muted">
            <Info className="h-3.5 w-3.5" aria-hidden />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-auto max-w-xs p-2.5 text-xs leading-snug"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
