import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PERIOD_LABEL, type PeriodKey } from "@/lib/period";

const KEYS: PeriodKey[] = ["today", "yesterday", "this_week", "last_week", "last_30_days", "this_month", "last_month"];

/** Period picker for the pilot pages. The page keeps the value in its ?period= search param. */
export function PeriodBar({ value, onChange }: { value: PeriodKey; onChange: (k: PeriodKey) => void }) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={value}
      onValueChange={(v) => { if (v) onChange(v as PeriodKey); }}
      aria-label="Period"
      className="flex-wrap justify-start"
    >
      {KEYS.map((k) => (
        <ToggleGroupItem key={k} value={k} className="text-xs">{PERIOD_LABEL[k]}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
