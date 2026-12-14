import { ArrowDown, ArrowUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { TermInfo } from "@/components/explain/TermInfo";
import { SOURCE_LABEL, termOf, type Source } from "@/lib/glossary";
import { cn } from "@/lib/utils";

export interface StatProps {
  label: string;
  value: number | null;
  previous?: number | null;
  kind: "count" | "rate";
  /** Sample size behind the number; under 30 is marked thin. */
  n?: number;
  source: Source;
  term?: string;
}

const fmt = (v: number, kind: StatProps["kind"]) =>
  kind === "rate" ? `${(v * 100).toFixed(1)}%` : v.toLocaleString("en-IN");

function delta(value: number, previous: number, kind: StatProps["kind"]): { text: string; dir: -1 | 0 | 1 } {
  const diff = value - previous;
  const dir = diff > 0 ? 1 : diff < 0 ? -1 : 0;
  const sign = diff > 0 ? "+" : "";
  if (kind === "rate") return { text: `${sign}${(diff * 100).toFixed(1)} pts`, dir };
  if (previous === 0) return { text: value === 0 ? "no change" : "new", dir: value === 0 ? 0 : 1 };
  return { text: `${sign}${diff.toLocaleString("en-IN")} (${sign}${((diff / previous) * 100).toFixed(1)}%)`, dir };
}

/** One number tile for the pilot pages: value, change against the previous period, sample size and source. */
export function Stat({ label, value, previous, kind, n, source, term }: StatProps) {
  const t = term ? termOf(term) : undefined;
  const thin = typeof n === "number" && n < 30;
  const d = value !== null && previous !== null && previous !== undefined ? delta(value, previous, kind) : null;
  const Arrow = d?.dir === 1 ? ArrowUp : d?.dir === -1 ? ArrowDown : null;
  return (
    <Card className="flex flex-col gap-1 p-4">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <span>{label}</span>
        {t && <TermInfo term={t} />}
      </div>
      <div className={cn("text-2xl font-semibold tabular-nums", value === null && "text-base font-medium text-muted-foreground")}>
        {value === null ? "Not reported" : fmt(value, kind)}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        {d && (
          <span className={cn("inline-flex items-center gap-0.5 tabular-nums", thin && "opacity-60")}>
            {Arrow && <Arrow className="h-3 w-3" aria-hidden />}
            {d.text}
          </span>
        )}
        {thin && <span>{`thin (n=${n})`}</span>}
        <span>{SOURCE_LABEL[source]}</span>
      </div>
    </Card>
  );
}
