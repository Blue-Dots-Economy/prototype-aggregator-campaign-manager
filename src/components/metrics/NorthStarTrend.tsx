import { useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import { Panel } from "@/components/Panel";
import { TermInfo } from "@/components/explain/TermInfo";
import { termOf } from "@/lib/glossary";
import { useExplain } from "@/components/explain/ExplainContext";
import { Button } from "@/components/ui/button";
import { fetchNorthStar } from "@/lib/north-star.functions";

const tooltipStyle = {
  contentStyle: {
    background: "var(--color-card)",
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    fontSize: 12,
  },
} as const;

const TREND_TERM = termOf("north-star-trend");

export interface NorthStarTrendPoint {
  label?: string;
  day?: string;
  date?: string;
  type?: string;
  language?: string;
  answered: number;
  high_intent: number;
  converted: number;
}

const SERIES = [
  { key: "pickup_to_app", name: "Pickup → Application", color: "var(--color-chart-1)" },
  { key: "highintent_to_app", name: "High-Intent → Application", color: "var(--color-chart-2)" },
  { key: "pickup_to_highintent", name: "Pickup → High-Intent", color: "var(--color-chart-3)" },
] as const;

const WINDOWS = [
  { count: 1, label: "Last 1" },
  { count: 3, label: "Last 3" },
  { count: 5, label: "Last 5" },
  { count: 10, label: "Last 10" },
] as const;

export const pct = (n: number, d: number): number | null => (d > 0 ? Number(((n / d) * 100).toFixed(1)) : null);

export function pooledTotals(rows: Pick<NorthStarTrendPoint, "answered" | "high_intent" | "converted">[], key: (typeof SERIES)[number]["key"]) {
  let num = 0;
  let den = 0;
  for (const row of rows) {
    const n = key === "pickup_to_highintent" ? row.high_intent : row.converted;
    const d = key === "highintent_to_app" ? row.high_intent : row.answered;
    if (d > 0) {
      num += n;
      den += d;
    }
  }
  return { num, den };
}

export function NorthStarTrend({
  program,
  campaigns,
}: {
  program: string;
  campaigns: NorthStarTrendPoint[];
}) {
  const explain = useExplain();
  const fetchFn = useServerFn(fetchNorthStar);
  const northStarQuery = useQuery({
    queryKey: ["north-star", program],
    queryFn: () => fetchFn({ data: { program } }),
    staleTime: 5 * 60_000,
  });
  const config = northStarQuery.data;

  // One point per campaign run: a campaign is a distinct (date x type x language) run.
  const data = useMemo(() => {
    const m = new Map<
      string,
      { date: string; label: string; answered: number; high_intent: number; converted: number }
    >();
    for (const p of campaigns ?? []) {
      const date = p.date || p.day || "";
      const bits = [p.type, p.language].filter(Boolean).join(" · ");
      const key = `${date}|${bits}`;
      const cur =
        m.get(key) ??
        { date, label: bits ? `${date} ${bits}` : date || p.label || "—", answered: 0, high_intent: 0, converted: 0 };
      cur.answered += p.answered ?? 0;
      cur.high_intent += p.high_intent ?? 0;
      cur.converted += p.converted ?? 0;
      m.set(key, cur);
    }
    return [...m.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((c) => ({
        label: c.label,
        answered: c.answered,
        high_intent: c.high_intent,
        converted: c.converted,
        pickup_to_app: pct(c.converted, c.answered),
        highintent_to_app: pct(c.converted, c.high_intent),
        pickup_to_highintent: pct(c.high_intent, c.answered),
      }));
  }, [campaigns]);

  const targets = new Map((config ?? []).map((r) => [r.key, r.threshold]));

  // Pooled (weighted) rate: sum(numerators) / sum(denominators) over the window.
  // Runs with a zero denominator contribute nothing instead of entering as a hard 0%.
  const pooled = (
    rows: typeof data,
    key: (typeof SERIES)[number]["key"],
  ) => {
    const { num, den } = pooledTotals(rows, key);
    return {
      rate: pct(num, den),
      num,
      den,
      runs: rows.length,
      parts: rows.map((r) => {
        const n =
          key === "pickup_to_highintent" ? r.high_intent : r.converted;
        const d =
          key === "highintent_to_app" ? r.high_intent : r.answered;
        return `${r.label}: ${n}/${d}`;
      }),
    };
  };

  const averages = useMemo(() => {
    const out: Record<string, ReturnType<typeof pooled>> = {};
    for (const s of SERIES) out[s.key] = pooled(data, s.key);
    return out;
  }, [data]);

  const rolling = useMemo(() => {
    const out: Record<string, Record<string, ReturnType<typeof pooled>>> = {};
    for (const s of SERIES) {
      out[s.key] = {};
      for (const w of WINDOWS) out[s.key][w.label] = pooled(data.slice(-w.count), s.key);
    }
    return out;

  }, [data]);


  if (northStarQuery.isError) {
    return <Panel title="North Star performance over time"><div role="alert" className="flex items-center justify-between gap-3 py-4 text-sm text-muted-foreground"><span>North Star targets could not be loaded.</span><Button size="sm" variant="outline" onClick={() => void northStarQuery.refetch()}>Retry</Button></div></Panel>;
  }

  if (data.length === 0) return null;

  return (
    <Panel
      title="North Star performance over time"
      description={explain ? "Conversion rates per call date against shared targets" : "Per-campaign conversion rates against shared targets"}
      action={TREND_TERM && <TermInfo term={TREND_TERM} />}
    >
      <div className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
            <YAxis
              tick={{ fontSize: 11 }}
              stroke="var(--color-muted-foreground)"
              tickFormatter={(v) => `${v}%`}
            />
            <Tooltip {...tooltipStyle} formatter={(v: number) => `${v}%`} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {SERIES.map((s) => {
              const t = targets.get(s.key);
              return t == null ? null : (
                <ReferenceLine
                  key={`t-${s.key}`}
                  y={t}
                  stroke={s.color}
                  strokeDasharray="4 4"
                  strokeOpacity={0.5}
                />
              );
            })}
            {SERIES.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {SERIES.map((s) => {
          const t = targets.get(s.key);
          const rate = averages[s.key].rate;
          return (
            <div key={`avg-${s.key}`} className="rounded-md border border-border px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                <span className="truncate">{s.name}</span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span
                  className="text-lg font-semibold tabular-nums"
                  title={`${averages[s.key].num} / ${averages[s.key].den}`}
                >
                  {rate == null ? "—" : `${rate.toFixed(1)}%`}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  pooled {averages[s.key].num}/{averages[s.key].den} · {data.length}{" "}
                  {data.length === 1 ? "campaign" : "campaigns"}
                  {t == null ? "" : ` · target ${t}%`}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                {WINDOWS.map((w) => {
                  const r = rolling[s.key][w.label];
                  return (
                    <span key={w.label} title={r.parts.join("\n") || "no runs"}>
                      {w.label}:{" "}
                      <span className="font-medium text-foreground">{r.rate == null ? "—" : `${r.rate.toFixed(1)}%`}</span>
                      <span className="text-[10px]">
                        {" "}
                        ({r.num}/{r.den})
                      </span>
                    </span>
                  );
                })}
              </div>

            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {explain ? (
          <>
            Rates are pooled across the {data.length} {data.length === 1 ? "call date" : "call dates"} in
            range — total numerator ÷ total denominator. Dates with no calls show an em dash instead of
            0%. Last 1/3/5/10 use the most recent call dates (or
            fewer if the range is shorter). Each point is one call date, with all campaign types and
            languages on that day together.
          </>
        ) : (
          <>
            Rates are pooled across the {data.length} {data.length === 1 ? "campaign" : "campaigns"} in
            range — total numerator ÷ total denominator. Runs with no calls show an em dash instead of
            0%. Last 1/3/5/10 use the most recent campaign runs (or
            fewer if the range is shorter). A campaign is one date × type × language run.
          </>
        )}{" "}Dashed lines

        show the shared target for each metric (set them in North Star Metrics).
      </p>
    </Panel>
  );
}
