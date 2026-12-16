// Headline number strip in the bluedotsdashboard Results style: one framed strip with 1px dividers,
// a navy display value, a small trend line, the change against the previous period and a footnote.
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";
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
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points.map((v, i) => ({ i, v }))} margin={{ top: 1, right: 0, bottom: 1, left: 0 }}>
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <Area type="monotone" dataKey="v" stroke={color} fill={color} fillOpacity={0.15} strokeWidth={1.5} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </div>
      <div className="mt-1">
        {notReported ? (
          <p className="text-lg font-medium text-muted-foreground">Not reported</p>
        ) : (
          <p className="whitespace-nowrap font-display text-xl font-bold tabular-nums text-brand-navy sm:text-2xl">{value}</p>
        )}
        {!notReported && delta != null && Number.isFinite(delta) ? <Delta pct={delta} unit={deltaUnit} label={deltaLabel} /> : null}
      </div>
      {footnote ? <p className="mt-1.5 text-xs text-muted-foreground">{footnote}</p> : null}
    </div>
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

/** One chapter of the Results story: numbered marker on a rail, eyebrow, a title that states the result, then its evidence. */
export function Step({
  n,
  id,
  eyebrow,
  title,
  lede,
  last,
  children,
}: {
  n: number;
  id: string;
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="relative scroll-mt-20 pl-11 sm:pl-14">
      <span aria-hidden className="absolute left-0 top-0 grid size-8 place-items-center rounded-full bg-brand-navy font-display text-sm font-bold text-background sm:size-9">{n}</span>
      {last ? null : <span aria-hidden className="absolute bottom-0 left-4 top-10 w-px bg-border sm:left-[18px]" />}
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{eyebrow}</p>
      <h2 id={`${id}-title`} className="mt-0.5 font-display text-xl font-semibold text-brand-navy sm:text-2xl">{title}</h2>
      {lede ? <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{lede}</p> : null}
      <div className="mt-4 space-y-3 pb-10">{children}</div>
    </section>
  );
}
