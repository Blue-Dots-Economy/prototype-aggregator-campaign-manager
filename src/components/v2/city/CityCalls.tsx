import { Panel } from "@/components/Panel";
import { Stat } from "@/components/v2/Stat";
import { BotFunnel } from "@/components/v2/bots/BotFunnel";
import { Columns } from "@/components/v2/bots/Columns";
import { voicemailByAgent } from "@/components/v2/home/queries";
import type { ResultsCity } from "@/lib/results-cities";
import type { CallsBreakdown, CallsOverview, ResultsOverview } from "@/lib/results.types";
import { answeredCalls, dkbSteps, kkbSteps, rateLabel } from "@/lib/v2/bots-funnel";
import { cityCalls, type City } from "@/lib/v2/city-rollup";

const num = (n: number) => n.toLocaleString("en-IN");
const answeredOf = (b: CallsBreakdown) => answeredCalls(b.funnel.connected_calls, b.stages.voicemail);
const rate = (n: number, d: number) => (d ? n / d : null);

type Side = { overview?: ResultsOverview; calls?: CallsOverview };

/** Calls in one city: volume, pickup, both program funnels; the other city alongside on demand. */
export function CityCalls({ city, overview, calls, compare }: { city: City; overview: ResultsOverview; calls: CallsOverview; compare?: Side & { label: string; code: ResultsCity } }) {
  if (overview.kpis.calls === 0) return <Panel><p className="text-sm text-muted-foreground">{`Raya has no calls for ${city.label} in this period.`}</p></Panel>;
  const now = calls.now; const prev = calls.previous;
  const ans = answeredOf(now);
  const mine = cityCalls(overview.agents, voicemailByAgent(now.agents), city.code);
  const o = compare?.overview && compare.calls ? { b: compare.calls.now, c: cityCalls(compare.overview.agents, voicemailByAgent(compare.calls.now.agents), compare.code) } : null;
  const days = overview.daily.map((d) => ({ key: (d.day ?? "").slice(5), value: d.calls, sub: d.connected }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Calls" value={now.funnel.calls} previous={prev?.funnel.calls} kind="count" source="raya" term="raya-calls" />
        <Stat label="Pickup rate (voicemail apart)" value={rate(ans, now.funnel.calls)} previous={prev ? rate(answeredOf(prev), prev.funnel.calls) : null} kind="rate" n={now.funnel.calls} source="raya" />
        <Stat label="People reached" value={now.funnel.reached} previous={prev?.funnel.reached} kind="count" source="raya" term="people-reached" />
      </div>

      {compare && (
        <Panel title={`${city.label} and ${compare.label}`} description="Same period, same definitions.">
          {!o ? <p className="text-sm text-muted-foreground">{`Loading ${compare.label}...`}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs text-muted-foreground"><th scope="col" className="py-2 pr-4 text-left font-medium" /><th scope="col" className="py-2 pr-4 text-left font-medium">{city.label}</th><th scope="col" className="py-2 text-left font-medium">{compare.label}</th></tr></thead>
                <tbody className="tabular-nums">
                  <tr className="border-b"><th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">Calls</th><td className="py-2 pr-4">{num(now.funnel.calls)}</td><td>{num(o.b.funnel.calls)}</td></tr>
                  <tr className="border-b"><th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">Pickup</th><td className="py-2 pr-4">{rateLabel(ans, now.funnel.calls)}</td><td>{rateLabel(answeredOf(o.b), o.b.funnel.calls)}</td></tr>
                  <tr className="border-b"><th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">KKB applied, of answered</th><td className="py-2 pr-4">{rateLabel(mine.kkb.metrics.counts["Applied"] ?? 0, mine.kkb.answered)}</td><td>{rateLabel(o.c.kkb.metrics.counts["Applied"] ?? 0, o.c.kkb.answered)}</td></tr>
                  <tr><th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">DKB new job posted, of answered</th><td className="py-2 pr-4">{rateLabel(mine.dkb.metrics.counts["New job posted"] ?? 0, mine.dkb.answered)}</td><td>{rateLabel(o.c.dkb.metrics.counts["New job posted"] ?? 0, o.c.dkb.answered)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="KKB funnel, job seekers" description="Answered calls through to applications. Each rate is of the step above.">
          {mine.kkb.calls ? <BotFunnel steps={kkbSteps(mine.kkb.metrics.counts, mine.kkb.answered)} compare={o ? kkbSteps(o.c.kkb.metrics.counts, o.c.kkb.answered) : undefined} compareLabel={compare?.label} /> : <p className="text-sm text-muted-foreground">No KKB calls in this period.</p>}
        </Panel>
        <Panel title="DKB funnel, employers" description="Answered calls through to agreeing to post a job.">
          {mine.dkb.calls ? <BotFunnel steps={dkbSteps(mine.dkb.metrics.counts, mine.dkb.answered)} compare={o ? dkbSteps(o.c.dkb.metrics.counts, o.c.dkb.answered) : undefined} compareLabel={compare?.label} /> : <p className="text-sm text-muted-foreground">No DKB calls in this period.</p>}
        </Panel>
      </div>

      {days.length > 1 && (
        <Panel title="Calls by day" description="Grey: calls dialled. Blue: connected (voicemail included, Raya does not split it by day).">
          <Columns label="Calls by day" data={days} />
        </Panel>
      )}
    </div>
  );
}
