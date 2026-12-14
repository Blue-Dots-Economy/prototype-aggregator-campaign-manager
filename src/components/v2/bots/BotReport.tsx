import { Panel } from "@/components/Panel";
import { Stat } from "@/components/v2/Stat";
import { NotYet } from "@/components/v2/city/NotYet";
import type { CallsOverview, ResultsOverview } from "@/lib/results.types";
import { answeredCalls, dkbSteps, firstAnswerShares, kkbSteps, rateLabel } from "@/lib/v2/bots-funnel";
import { BotFunnel } from "./BotFunnel";
import { Columns } from "./Columns";

const num = (n: number) => n.toLocaleString("en-IN");
const ORDINAL = ["", "1st attempt", "2nd attempt", "3rd attempt", "4th or later"];
const STAGES = [
  ["voicemail", "Voicemail", "A recorded message, not a person"],
  ["no_words", "Picked up, no words", "Nothing said after hello"],
  ["opening", "Opening only", "Hung up during the bot's first two lines"],
  ["short_talk", "Short talk", "Under 60 seconds"],
  ["talk", "Talk", "60 seconds or more"],
  ["unread", "Not read yet", "No transcript stage recorded"],
] as const;

function Row({ label, n, base, note }: { label: string; n: number; base: number; note?: string }) {
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span>{label}</span>
        <span className="tabular-nums">{num(n)}<span className="ml-2 text-xs text-muted-foreground">{rateLabel(n, base)}</span></span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden><div className="h-1.5 rounded-full bg-brand" style={{ width: `${base ? Math.min(1, n / base) * 100 : 0}%` }} /></div>
      {note && <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>}
    </li>
  );
}

/** One bot's page body: funnel first, then volume, why people drop, retries and data captured. */
export function BotReport({ program, overview, calls }: { program: "kkb" | "dkb"; overview: ResultsOverview; calls: CallsOverview }) {
  const k = overview.kpis; const now = calls.now; const prev = calls.previous;
  const answered = answeredCalls(now.funnel.connected_calls, now.stages.voicemail);
  const prevAnswered = prev ? answeredCalls(prev.funnel.connected_calls, prev.stages.voicemail) : null;
  const steps = program === "kkb" ? kkbSteps(k.counts, answered) : dkbSteps(k.counts, answered);
  const stagesBase = now.funnel.connected_calls;
  const tries = firstAnswerShares(now.tries);
  const byHour = Array.from({ length: 24 }, (_, h) => { const r = now.hours.find((x) => x.hour === h); return { key: `${String(h).padStart(2, "0")}:00`, value: r?.calls ?? 0, sub: r?.connected ?? 0 }; });
  const days = overview.daily.map((d) => ({ key: (d.day ?? "").slice(5), value: d.calls, sub: d.connected }));

  return (
    <div className="space-y-4">
      <Panel title={program === "kkb" ? "Funnel: answered to applied" : "Funnel: answered to agreed to post"} description="Calls that reached each step. Each rate is of the step above; thin under 30.">
        <BotFunnel steps={steps} />
      </Panel>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Calls dialled" value={now.funnel.calls} previous={prev?.funnel.calls} kind="count" source="raya" term="raya-calls" />
        <Stat label="Answered (voicemail apart)" value={now.funnel.calls ? answered / now.funnel.calls : null} previous={prev && prev.funnel.calls && prevAnswered !== null ? prevAnswered / prev.funnel.calls : null} kind="rate" n={now.funnel.calls} source="raya" />
        <Stat label="People reached" value={now.funnel.reached} previous={prev?.funnel.reached} kind="count" source="raya" term="people-reached" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Calls by day" description="Grey: dialled. Blue: connected, voicemail included.">
          {days.length > 1 ? <Columns label="Calls by day" data={days} /> : <p className="text-sm text-muted-foreground">{`${num(k.calls)} calls on one day. Pick a longer period to see days.`}</p>}
        </Panel>
        <Panel title="Calls by hour, IST" description="Grey: dialled. Blue: connected, voicemail included.">
          <Columns label="Calls by IST hour" data={byHour} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="How far connected calls got" term="end-stage" description={`Share of ${num(stagesBase)} connected calls.`}>
          <ul className="space-y-3">{STAGES.map(([key, label, note]) => <Row key={key} label={label} n={now.stages[key]} base={stagesBase} note={note} />)}</ul>
        </Panel>
        <Panel title="Why calls ended" term="why-calls-ended" description="Drop reasons Raya recorded, top 10.">
          {overview.dropReasons.length ? <ul className="space-y-3">{overview.dropReasons.map((d) => <Row key={d.label} label={d.label.charAt(0).toUpperCase() + d.label.slice(1)} n={d.calls} base={overview.dropTotal} />)}</ul> : <p className="text-sm text-muted-foreground">Raya recorded no drop reasons in this period.</p>}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Retries: first answered on" description="People reached, by the attempt that first reached them.">
          {tries.n ? <ul className="space-y-3">{tries.rows.map((r) => <Row key={r.k} label={ORDINAL[r.k] ?? `${r.k}th attempt`} n={r.people} base={tries.n} />)}</ul> : <p className="text-sm text-muted-foreground">No one was reached in this period.</p>}
        </Panel>
        <Panel title="Data captured" description="Of connected calls where the bot asked for location.">
          <ul className="space-y-3">
            <Row label="Location asked" n={k.loc_asked} base={k.connected} note="Of connected calls" />
            <Row label="Any location captured" n={k.loc_any} base={k.loc_asked} />
            <Row label="PIN code" n={k.loc_pin} base={k.loc_asked} />
            <Row label="Area" n={k.loc_area} base={k.loc_asked} />
            <Row label="Nearby landmark" n={k.loc_near} base={k.loc_asked} />
            {program === "dkb" && <Row label="New job mentioned" n={k.counts["New job mentioned"] ?? 0} base={answered} note="Of answered calls" />}
          </ul>
          {program === "kkb" && <div className="mt-4 space-y-2"><NotYet title="Age" needs="an age field in the Raya call outputs" /><NotYet title="Job match score" needs="the recommendation score stored with each call" /></div>}
        </Panel>
      </div>
    </div>
  );
}
