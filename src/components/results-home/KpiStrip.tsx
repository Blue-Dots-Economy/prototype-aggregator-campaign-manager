// Headline number strip in the bluedotsdashboard Results style: one framed strip with 1px dividers,
// a navy display value, a small trend line, the change against the previous period and a footnote.
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { InfoTip } from "@/components/explain/InfoTip";
import { cn } from "@/lib/utils";

export function KpiStrip({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
      {children}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  info,
  delta,
  deltaUnit = "%",
  deltaLabel,
  series,
  color = "var(--color-chart-1)",
  footnote,
  notReported,
  deltaText,
  deltaTone = "flat",
}: {
  label: string;
  value: ReactNode;
  /** What the number means, shown on hover of the (i) next to the label. */
  info: ReactNode;
  /** Change vs the previous period: percent, or percentage points with deltaUnit "pp". */
  delta?: number | null;
  deltaUnit?: "%" | "pp";
  deltaLabel?: string;
  series?: number[];
  color?: string;
  footnote?: ReactNode;
  notReported?: boolean;
  /** Change as exact words (People & Jobs), shown instead of the percent. */
  deltaText?: string;
  deltaTone?: "up" | "down" | "flat";
}) {
  const points = (series ?? []).filter((n) => Number.isFinite(n));
  const showSpark = !notReported && points.length >= 2;
  return (
    <div className="min-w-0 bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1 text-sm font-medium text-muted-foreground">
          <span className="line-clamp-2">{label}</span>
          <InfoTip label={label}>{info}</InfoTip>
        </p>
        {showSpark ? (
          <div className="hidden h-6 w-12 shrink-0 sm:block" aria-hidden>
            <Sparkline points={points} color={color} />
          </div>
        ) : null}
      </div>
      <div className="mt-1">
        {notReported ? (
          <p className="text-lg font-medium text-muted-foreground">Not reported</p>
        ) : (
          <p className="whitespace-nowrap font-display text-xl font-bold tabular-nums text-brand-navy sm:text-2xl">{value}</p>
        )}
        {!notReported && deltaText ? <TextDelta text={deltaText} tone={deltaTone} /> : !notReported && delta != null && Number.isFinite(delta) ? <Delta pct={delta} unit={deltaUnit} label={deltaLabel} /> : null}
      </div>
      {footnote ? <p className="mt-1.5 text-xs text-muted-foreground">{footnote}</p> : null}
    </div>
  );
}

/** Tiny trend line, 48x24, scaled to the series' own min and max. Kept as plain SVG so this page does not load recharts. */
function Sparkline({ points, color }: { points: number[]; color: string }) {
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  const xy = points.map((v, i) => `${(i / (points.length - 1)) * 48},${23 - ((v - min) / span) * 22}`).join(" ");
  return (
    <svg viewBox="0 0 48 24" preserveAspectRatio="none" className="h-full w-full">
      <polygon points={`0,24 ${xy} 48,24`} fill={color} fillOpacity={0.15} />
      <polyline points={xy} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function TextDelta({ text, tone }: { text: string; tone: "up" | "down" | "flat" }) {
  const Icon = tone === "up" ? ArrowUpRight : ArrowDownRight;
  const cls = tone === "flat" ? "text-muted-foreground" : tone === "up" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
  return (
    <p className={cn("mt-0.5 flex items-center gap-1 text-xs tabular-nums", cls)}>
      {tone === "flat" ? null : <Icon className="size-3.5 shrink-0" aria-hidden />}
      <span>{text}</span>
    </p>
  );
}

function Delta({ pct, unit, label }: { pct: number; unit: "%" | "pp"; label?: string }) {
  const rounded = Math.round(Math.abs(pct) * 10) / 10;
  const flat = rounded === 0;
  const up = pct > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const tone = flat ? "text-muted-foreground" : up ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
  return (
    <p className="mt-0.5 flex items-center gap-1 text-xs">
      <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", tone)}>
        {flat ? null : <Icon className="size-3.5" aria-hidden />}
        {`${flat ? "" : up ? "+" : "−"}${rounded.toLocaleString("en-IN")}${unit === "pp" ? " pts" : "%"}`}
      </span>
      {label ? <span className="text-muted-foreground">{label}</span> : null}
    </p>
  );
}

/** Panel in the bluedotsdashboard look: navy display title, (i) meaning on hover, optional action. */
export function Section({
  title,
  description,
  info,
  action,
  flush,
  children,
}: {
  title: string;
  description?: string;
  info?: ReactNode;
  action?: ReactNode;
  /** No padding: a table runs edge to edge; the title row keeps its padding. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", flush ? "overflow-hidden" : "p-4")}>
      <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2", flush ? "border-b px-4 py-3" : "mb-3")}>
        <div>
          <h2 className="flex items-center gap-1 font-display text-base font-semibold text-brand-navy">
            {title}
            {info ? <InfoTip label={title}>{info}</InfoTip> : null}
          </h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

