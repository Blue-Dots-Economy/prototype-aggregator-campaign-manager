import { BlueDotsMark } from "@/components/layout/BlueDotsMark";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { getLiveJobCounts, type LiveJobState } from "@/lib/live-jobs.functions";
import { agoText, istClock } from "@/lib/live-jobs.format";

export const Route = createFileRoute("/live-jobs")({
  head: () => ({
    meta: [
      { title: "Live jobs · Blue Dots" },
      { name: "description", content: "Live count of Blue Dots job postings in Uttar Pradesh and Karnataka." },
      { property: "og:title", content: "Live jobs · Blue Dots" },
      { property: "og:description", content: "Live count of Blue Dots job postings in Uttar Pradesh and Karnataka." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LiveJobsPage,
});

const NAMES: Record<string, string> = { UP: "Uttar Pradesh", KA: "Karnataka" };

function LiveJobsPage() {
  const fetchCounts = useServerFn(getLiveJobCounts);
  const q = useQuery({ queryKey: ["live-jobs"], queryFn: () => fetchCounts(), refetchInterval: 10_000, refetchIntervalInBackground: true });
  const last = useRef<{ states: LiveJobState[]; checkedAt: string } | null>(null);
  if (q.data?.ok) last.current = { states: q.data.states, checkedAt: q.data.checkedAt };
  const error = q.data && !q.data.ok ? q.data.error : q.isError ? "Could not read job counts right now." : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const good = last.current;

  return (
    <div className="dark min-h-screen bg-background text-foreground px-6 py-8 sm:px-12">
      <header className="flex items-center justify-between gap-4">
        <BlueDotsMark caption={false} className="w-40 items-start" />
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="relative flex h-3 w-3" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--brand-dot)] opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[var(--brand-dot)]" />
          </span>
          {good ? `Updated ${istClock(good.checkedAt)} IST` : error ? "Not updated" : "Loading…"}
        </div>
      </header>
      <h1 className="mt-8 text-3xl font-bold sm:text-4xl">Live jobs</h1>
      {error && <p role="alert" className="mt-3 text-sm text-rose-400">{error}</p>}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {["UP", "KA"].map((code) => {
          const s = good?.states.find((x) => x.state === code);
          return (
            <section key={code} className="rounded-2xl border bg-card p-5 sm:p-8">
              <h2 className="text-2xl font-semibold">{NAMES[code]}</h2>
              <div className="mt-6 grid grid-cols-3 gap-4">
                {([["Total jobs", s?.total], ["Open now", s?.open], ["Posted today", s?.today]] as const).map(([label, v]) => (
                  <div key={label}>
                    <div className="text-3xl font-bold tabular-nums sm:text-5xl xl:text-6xl">{v === undefined ? "—" : v.toLocaleString("en-IN")}</div>
                    <div className="mt-2 text-sm uppercase tracking-wider text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>
              <p className="mt-6 text-sm text-muted-foreground">{s ? agoText(s.lastPostedAt, now) : "—"}</p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
