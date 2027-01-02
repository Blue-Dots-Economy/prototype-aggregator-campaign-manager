import { useState } from "react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
/** Last N days as whole dates, today included: quickRange(7, "2026-12-31") = 25 Dec to 31 Dec. */
export function quickRange(days: number, today: string): { from: string; to: string } {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * DAY).toISOString().slice(0, 10);
  return { from, to: today };
}
const QUICK = [7, 30, 90] as const;
const toDate = (d: string) => { const [y, m, day] = d.split("-").map(Number); return new Date(y, m - 1, day); };
const toKey = (d: Date) => format(d, "yyyy-MM-dd");

/** Period: the fixed periods, quick "Last N days" ranges and a two-month calendar for any range. Dates apply on Apply, not on each click. */
export function PeriodPicker<T extends string>({ value, periods, custom, label, today, active, onPeriod, onCustom }: {
  value: T | "custom"; periods: [T, string][]; custom: { from: string; to: string }; label: string; today: string; active: boolean;
  onPeriod: (p: T) => void; onCustom: (r: { from: string; to: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const mobile = useIsMobile();
  const openWith = (o: boolean) => { setOpen(o); if (o) setDraft(custom.from ? { from: toDate(custom.from), to: custom.to ? toDate(custom.to) : undefined } : undefined); };
  const pick = (fn: () => void) => { fn(); setOpen(false); };
  const isQuick = (n: number) => value === "custom" && custom.from === quickRange(n, today).from && custom.to === today;
  const item = (on: boolean) => cn("min-h-11 rounded-md px-3 text-left text-sm md:min-h-8", on ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground");
  const draftText = draft?.from ? (draft.to && toKey(draft.to) !== toKey(draft.from) ? `${format(draft.from, "d MMM yyyy")} to ${format(draft.to, "d MMM yyyy")}` : format(draft.from, "d MMM yyyy")) : "Pick a start date, then an end date";
  return <Popover open={open} onOpenChange={openWith}>
    <PopoverTrigger asChild>
      <Button variant="outline" aria-label={`Period: ${label}`} className={cn("inline-flex h-auto min-h-11 items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[13px] shadow-none md:min-h-9", active && "border-primary/30 bg-primary/10 text-foreground")}>
        <span className={cn("text-xs text-muted-foreground", active && "text-primary/80")}>Period</span><span>{label}</span><ChevronDown className="h-3 w-3 opacity-60" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-auto max-w-[calc(100vw-1rem)] p-0">
      <div className="flex flex-col md:flex-row">
        <div role="group" aria-label="Periods" className="grid grid-cols-2 gap-0.5 border-b p-2 md:flex md:w-40 md:flex-col md:border-b-0 md:border-r">
          {periods.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => pick(() => onPeriod(k))} className={item(value === k)}>{l}</button>)}
          <span className="col-span-2 my-1 border-t" aria-hidden />
          {QUICK.map(n => <button key={n} type="button" aria-pressed={isQuick(n)} onClick={() => pick(() => onCustom(quickRange(n, today)))} className={item(isQuick(n))}>Last {n} days</button>)}
        </div>
        <div className="p-1">
          <Calendar className="[--cell-size:2.75rem] md:[--cell-size:2rem]" mode="range" numberOfMonths={mobile ? 1 : 2} selected={draft} onSelect={setDraft} defaultMonth={draft?.from ?? toDate(today)} disabled={{ after: toDate(today) }} weekStartsOn={1} />
          <div className="flex flex-wrap items-center justify-end gap-2 border-t px-3 py-2">
            <span className="mr-auto text-xs text-muted-foreground">{draftText}</span>
            <Button variant="ghost" size="sm" className="h-11 md:h-8" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" className="h-11 md:h-8" disabled={!draft?.from} onClick={() => draft?.from && pick(() => onCustom({ from: toKey(draft.from!), to: toKey(draft.to ?? draft.from!) }))}>Apply</Button>
          </div>
        </div>
      </div>
    </PopoverContent>
  </Popover>;
}
