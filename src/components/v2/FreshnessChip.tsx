import { useEffect, useState } from "react";

const istTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });

function ago(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** "Data as of 14:05 IST · Raya calls, Master sheet". Uses the oldest source, so the time never flatters. */
export function FreshnessChip({ sources }: { sources: { label: string; at: string | null }[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const known = sources.filter((s) => s.at);
  const missing = sources.filter((s) => !s.at);
  const oldest = known.reduce<number | null>((m, s) => {
    const t = new Date(s.at as string).getTime();
    return m === null || t < m ? t : m;
  }, null);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 rounded-full border px-3 py-1 text-xs text-muted-foreground">
      {oldest !== null && (
        <span title={ago(now - oldest)}>
          {`Data as of ${istTime.format(oldest)} IST · ${known.map((s) => s.label).join(", ")}`}
        </span>
      )}
      {missing.map((s) => (
        <span key={s.label} className="text-amber-700 dark:text-amber-400">{`${s.label} never synced`}</span>
      ))}
    </span>
  );
}
