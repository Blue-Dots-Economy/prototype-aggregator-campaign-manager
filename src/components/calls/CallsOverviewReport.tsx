import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Panel } from "@/components/Panel";
import { MetricCard } from "@/components/metrics/MetricCard";
import { TermLabel } from "@/components/explain/TermLabel";
import { CITY_LABELS } from "@/lib/results-cities";
import { ratio } from "@/lib/results.model";
import type { CallsOverview, ResultsAgent } from "@/lib/results.types";

const num = (n: number) => n.toLocaleString("en-IN");
const pct = (n: number, base: number) => {
  const r = ratio(n, base);
  return r === null ? "—" : `${(r * 100).toFixed(1)}%`;
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STAGES: { key: keyof CallsOverview["now"]["stages"]; label: string; note: string }[] = [
  { key: "voicemail", label: "Voicemail", note: "A recorded message answered, not a person" },
  { key: "no_words", label: "Picked up, no words", note: "Nothing said after hello" },
  { key: "opening", label: "Opening only", note: "Hung up during the bot's first two lines" },
  { key: "short_talk", label: "Short talk", note: "A conversation under 60 seconds" },
  { key: "talk", label: "Talk", note: "A conversation of 60 seconds or more" },
];

function Bar({ label, value, detail, share, note }: { label: ReactNode; value: string; detail?: string; share: number | null; note?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-4 text-sm">
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 tabular-nums">
          {value}
          {detail && <span className="ml-1 text-xs text-muted-foreground">{detail}</span>}
        </span>
      </div>
      <div className="h-2 rounded-full bg-muted">
        <div className="h-2 rounded-full bg-brand" style={{ width: `${Math.min(1, share ?? 0) * 100}%` }} />
      </div>
      {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

function Table({ headings, rows }: { headings: ReactNode[]; rows: { id: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            {headings.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-left font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              {r.cells.map((c, i) => (
                <td key={i} className="whitespace-nowrap px-3 py-2 tabular-nums">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Raya calls overview: who was reached, how far calls got, when and after how many tries. */
export function CallsOverviewReport({ data, agents, from, to }: { data: CallsOverview; agents: ResultsAgent[]; from: string; to: string }) {
  const f = data.now.funnel;
  const p = data.previous?.funnel;
  const compare = data.previousRange ? `${data.previousRange.from} – ${data.previousRange.to}` : undefined;
  const steps: { label: string; term?: string; n: number; note?: string }[] = [
    { label: "Called", n: f.called, note: `${num(f.calls)} calls` },
    { label: "Picked up", term: "people-reached", n: f.reached, note: `${num(f.connected_calls)} connected calls, voicemail included` },
    { label: "Spoke with a person", term: "spoke-with-person", n: f.spoke, note: `${num(f.spoke_calls)} calls where the person said more than hello` },
    { label: "Stayed 90 s or more", term: "stayed-90", n: f.stayed },
    { label: "Engaged", term: "people-engaged", n: f.engaged, note: f.engaged_reported ? `of ${num(f.engaged_reported)} people whose bot reports engagement` : "No bot in view reports engagement" },
    { label: "Shown jobs", term: "people-jobs-shown", n: f.jobs_shown },
    { label: "Applied", term: "people-applied", n: f.applied, note: f.applied_reported ? `of ${num(f.applied_reported)} people whose bot reports applications` : "No bot in view reports applications" },
  ];
  const s = data.now.stages;
  const staged = s.voicemail + s.no_words + s.opening + s.short_talk + s.talk;
  const triesTotal = data.now.tries.reduce((a, t) => a + t.people, 0);
  const firstTry = data.now.tries.find((t) => t.k === 1)?.people ?? 0;
  const name = (id: string) => agents.find((a) => a.agent_id === id);
  const lost = steps.slice(1).map((st, i) => ({ label: st.label, lost: steps[i].n - st.n })).sort((a, b) => b.lost - a.lost)[0];

  return (
    <div className="space-y-5">
      <Panel title="In one line">
        <p className="text-sm leading-relaxed">
          From {from} to {to} the bots made <b>{num(f.calls)}</b> calls to <b>{num(f.called)}</b> people.{" "}
          <b>{num(f.reached)}</b> ({pct(f.reached, f.called)}) picked up and <b>{num(f.spoke)}</b> ({pct(f.spoke, f.called)}) spoke with the bot.{" "}
          <b>{num(f.applied)}</b> applied to a job.
          {lost && lost.lost > 0 && <> The biggest drop is at the step <b>{lost.label}</b>: {num(lost.lost)} people from the step before did not get there.</>}
          {triesTotal > 0 && <> {pct(firstTry, triesTotal)} of people who picked up did so on the first try.</>}
        </p>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard term="raya-people-called" value={f.called} previous={p?.called} comparisonLabel={compare} sub={`${num(f.calls)} calls`} />
        <MetricCard term="people-reached" label="Picked up" value={f.reached} previous={p?.reached} comparisonLabel={compare} sub={`${pct(f.reached, f.called)} of people called`} />
        <MetricCard term="spoke-with-person" value={f.spoke} previous={p?.spoke} comparisonLabel={compare} sub={`${pct(f.spoke, f.called)} of people called`} />
        <MetricCard term="people-engaged" value={f.engaged} previous={p?.engaged} comparisonLabel={compare} sub={f.engaged_reported ? `${pct(f.engaged, f.engaged_reported)} of people with a reported value` : "Not reported by bots in view"} />
        <MetricCard term="people-applied" value={f.applied} previous={p?.applied} comparisonLabel={compare} sub={`${pct(f.applied, f.called)} of people called`} />
      </div>
      {compare && <p className="-mt-2 text-xs text-muted-foreground">Arrows compare with {compare}, the same number of days just before.</p>}

      <Panel title="From call to application" term="people-funnel" description="Different people at each step. The right column is the share of people called; 'kept' is the share of the step before.">
        <div className="space-y-4">
          {steps.map((st, i) => (
            <Bar
              key={st.label}
              label={st.term ? <TermLabel id={st.term}>{st.label}</TermLabel> : st.label}
              value={num(st.n)}
              detail={i === 0 ? undefined : `${pct(st.n, f.called)} · kept ${pct(st.n, steps[i - 1].n)}`}
              share={ratio(st.n, f.called)}
              note={st.note}
            />
          ))}
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="How far answered calls got" term="end-stage" description={`${num(f.connected_calls)} connected calls. Shares are of calls whose transcript is read (${num(staged)}).`}>
          <div className="space-y-4">
            {STAGES.map((st) => <Bar key={st.key} label={st.label} value={num(s[st.key])} detail={pct(s[st.key], staged)} share={ratio(s[st.key], staged)} note={st.note} />)}
            {s.unread > 0 && <p className="text-xs text-muted-foreground">{num(s.unread)} connected calls have no transcript read yet and are left out.</p>}
          </div>
        </Panel>
        <Panel title="How many tries it takes" term="tries-to-reach" description="People who picked up, by the dial they first picked up on.">
          <div className="space-y-4">
            {data.now.tries.length === 0 ? <p className="text-sm text-muted-foreground">No one picked up in these dates.</p> : data.now.tries.map((t) => <Bar key={t.k} label={t.k === 4 ? "4th try or later" : `Try ${t.k}`} value={num(t.people)} detail={pct(t.people, triesTotal)} share={ratio(t.people, triesTotal)} />)}
          </div>
          <div className="mt-5">
            <p className="mb-2 flex items-center gap-1 text-xs font-medium text-muted-foreground"><TermLabel id="calls-per-person">Calls per person</TermLabel></p>
            <Table
              headings={["Dialled", "People", "Ever picked up"]}
              rows={data.now.attempts.map((a) => ({ id: String(a.k), cells: [a.k === 4 ? "4 times or more" : a.k === 1 ? "Once" : `${a.k} times`, num(a.people), `${num(a.reached)} · ${pct(a.reached, a.people)}`] }))}
            />
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="When people pick up" term="pickup-by-hour" description="Share of calls answered, by start hour in India time.">
          <div className="space-y-3">
            {data.now.hours.length === 0 ? <p className="text-sm text-muted-foreground">No call times recorded.</p> : data.now.hours.map((h) => <Bar key={h.hour} label={`${String(h.hour).padStart(2, "0")}:00`} value={pct(h.connected, h.calls)} detail={`${num(h.calls)} calls`} share={ratio(h.connected, h.calls)} />)}
          </div>
        </Panel>
        <Panel title="Which days work" term="pickup-by-weekday" description="By day of the week in India time.">
          <Table
            headings={["Day", "Calls", "Picked up", "Spoke"]}
            rows={data.now.weekdays.map((w) => ({ id: String(w.dow), cells: [WEEKDAYS[w.dow - 1], num(w.calls), pct(w.connected, w.calls), pct(w.spoke, w.calls)] }))}
          />
        </Panel>
      </div>

      <Panel title="Pick-up and talk by bot" term="bot-pickup" description="Which bot reaches people and which mostly hits voicemail.">
        <Table
          headings={["Bot", "City", "Calls", "Picked up", "Voicemail", "Spoke"]}
          rows={[...data.now.agents].sort((a, b) => b.calls - a.calls).map((a) => {
            const meta = name(a.agent_id);
            return { id: a.agent_id, cells: [meta?.agent_name || a.agent_id, meta?.city ? CITY_LABELS[meta.city] : "Not mapped", num(a.calls), pct(a.connected, a.calls), pct(a.voicemail, a.connected), pct(a.spoke, a.calls)] };
          })}
        />
        <p className="mt-3 text-xs text-muted-foreground">Engagement, applications and talk time per bot are in the bot results below. To listen to calls, open <Link to="/review" search={{ prefill: undefined }} className="underline">Call review</Link>.</p>
      </Panel>
    </div>
  );
}
