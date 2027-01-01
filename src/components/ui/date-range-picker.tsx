import { useState } from "react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { CalendarIcon, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export type DayRange = { from: string; to: string };

const DAY = 86_400_000;
const toDate = (d: string) => { const [y, m, day] = d.split("-").map(Number); return new Date(y, m - 1, day); };
const toKey = (d: Date) => format(d, "yyyy-MM-dd");
const show = (d: string) => format(toDate(d), "d MMM yyyy");
/** Last N days ending today, as YYYY-MM-DD: lastNDays(7, "2026-12-31") = 25 Dec to 31 Dec. */
const lastNDays = (n: number, today: string): DayRange => ({
  from: new Date(Date.parse(`${today}T00:00:00Z`) - (n - 1) * DAY).toISOString().slice(0, 10),
  to: today,
});
const rangeLabel = (r: DayRange) => (r.from === r.to ? show(r.from) : `${show(r.from)} – ${show(r.to)}`);

/**
 * A date range in one button: quick "Last N days" choices and a calendar for any range
 * (one month on phones, two on desktop). Calendar picks apply on Apply, presets at once.
 */
export function DateRangePicker({ value, onChange, today, presets = [7, 14, 30], label = "Dates", className }: {
  value: DayRange;
  onChange: (r: DayRange) => void;
  /** YYYY-MM-DD; later days can't be picked. */
  today: string;
  presets?: number[];
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const mobile = useIsMobile();
  const openWith = (o: boolean) => { setOpen(o); if (o) setDraft({ from: toDate(value.from), to: toDate(value.to) }); };
  const apply = (r: DayRange) => { onChange(r); setOpen(false); };
  const preset = presets.find((n) => { const r = lastNDays(n, today); return r.from === value.from && r.to === value.to; });
  const item = (on: boolean) => cn("min-h-11 rounded-md px-3 text-left text-sm md:min-h-8", on ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground");
  const draftText = draft?.from ? rangeLabel({ from: toKey(draft.from), to: toKey(draft.to ?? draft.from) }) : "Pick a start date, then an end date";
  return (
    <Popover open={open} onOpenChange={openWith}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={`${label}: ${rangeLabel(value)}`} className={cn("h-auto min-h-11 justify-start gap-2 px-3 font-normal md:min-h-9", className)}>
          <CalendarIcon className="size-4 text-muted-foreground" aria-hidden />
          <span className="truncate">{preset ? `Last ${preset} days` : rangeLabel(value)}</span>
          <ChevronDown className="ml-auto size-3.5 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto max-w-[calc(100vw-1rem)] p-0">
        <div className="flex flex-col md:flex-row">
          <div role="group" aria-label="Quick ranges" className="grid grid-cols-3 gap-0.5 border-b p-2 md:flex md:w-36 md:flex-col md:border-b-0 md:border-r">
            {presets.map((n) => (
              <button key={n} type="button" aria-pressed={preset === n} onClick={() => apply(lastNDays(n, today))} className={item(preset === n)}>Last {n} days</button>
            ))}
          </div>
          <div className="p-1">
            <Calendar mode="range" numberOfMonths={mobile ? 1 : 2} selected={draft} onSelect={setDraft} defaultMonth={draft?.from ?? toDate(today)} disabled={{ after: toDate(today) }} weekStartsOn={1} />
            <div className="flex flex-wrap items-center justify-end gap-2 border-t px-3 py-2">
              <span className="mr-auto text-xs text-muted-foreground">{draftText}</span>
              <Button variant="ghost" size="sm" className="h-11 md:h-8" onClick={() => setOpen(false)}>Cancel</Button>
              <Button size="sm" className="h-11 md:h-8" disabled={!draft?.from} onClick={() => draft?.from && apply({ from: toKey(draft.from), to: toKey(draft.to ?? draft.from) })}>Apply</Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
