// Pilot Calendar page: the bluedotsdashboard Calendar layout (month grid, legend, needs attention,
// phone agenda), read only. Called chips come from the campaign list behind Campaign Overview;
// planned and scheduled chips come from campaign requests.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/explain/PageHeader";
import { Section } from "@/components/results-home/KpiStrip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HubliUnavailableNotice } from "@/components/HubliUnavailableNotice";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { cn } from "@/lib/utils";
import {
  agendaOrder, istToday, monthEnd, monthGrid, needsAttention, requestDay, requestKind, shiftMonth, startTime,
  type RequestRow,
} from "@/lib/pilot-calendar";
import type { CampaignListItem } from "@/lib/snapshot.functions";
import { registry } from "@/programs/registry";
import { useCampaignList } from "@/programs/useProgramAggregates";
import { useCampaignRequests } from "./useCampaignRequests";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_IN_CELL = 3;
const NEEDS_SHOWN = 5;

const fmtInt = (n: number) => Math.round(n).toLocaleString("en-IN");
const fmtPct = (r: number | null) => (r == null ? "–" : `${Math.round(r * 100)}%`);
const fmtDay = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "No date";
const contactsOf = (n: number) => `${fmtInt(n)} ${n === 1 ? "contact" : "contacts"}`;
const statusText = (s: string) => (s === "pending" ? "Waiting for review" : s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " "));
const monthTitle = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

type Called = CampaignListItem & { program: "kkb" | "dkb" };
type Item = { kind: "p" | "s"; r: RequestRow } | { kind: "c"; c: Called };

const keyOf = (it: Item) => (it.kind === "c" ? `c-${it.c.program}-${it.c.campaignType}-${it.c.campaignDate}-${it.c.region ?? ""}` : `${it.kind}-${it.r.id}`);
// The pilot campaign page has the same param meaning as /campaigns/$campaign (raw campaign_type).
const campaignLink = (c: Called) => ({
  to: "/results/campaigns/$campaign" as const,
  params: { campaign: c.campaignType },
  search: {
    program: c.program, date: c.campaignDate || undefined,
    region: c.region === "GZB" || c.region === "KA" ? (c.region as "GZB" | "KA") : undefined,
    channel: undefined, row: undefined,
  },
});

/** Read-only month of planned, scheduled and called campaigns. */
export function CalendarPage({ month, onMonth }: { month: string; onMonth: (month: string) => void }) {
  const today = istToday();
  const filters = { state: "all", channel: "all", dateFrom: `${month}-01`, dateTo: monthEnd(month) };
  const kkb = useCampaignList(registry.kkb, filters);
  const dkb = useCampaignList(registry.dkb, filters);
  const requests = useCampaignRequests();

  const byDay = new Map<string, Item[]>();
  const at = (day: string) => {
    let v = byDay.get(day);
    if (!v) byDay.set(day, (v = []));
    return v;
  };
  // A scheduled request whose calls are already in the results is that Called chip, not a second one.
  const ran = (r: RequestRow, day: string) => ((r.program === "dkb" ? dkb : kkb).data ?? []).some((c) =>
    c.campaignType === r.campaign_type && c.campaignDate?.slice(0, 10) === day && (!r.region || !c.region || c.region === r.region));
  // While the month changes, requests (not keyed by month) would sit against the old month's calls: wait for the new list.
  const switching = kkb.isPlaceholderData || dkb.isPlaceholderData;
  for (const r of switching ? [] : requests.data ?? []) {
    const day = requestDay(r);
    const kind = requestKind(r);
    if (day && kind === "scheduled" && ran(r, day)) continue;
    if (day?.startsWith(month) && kind) at(day).push({ kind: kind === "planned" ? "p" : "s", r });
  }
  for (const [program, q] of [["kkb", kkb], ["dkb", dkb]] as const)
    for (const c of q.data ?? []) if (c.campaignDate?.startsWith(month)) at(c.campaignDate.slice(0, 10)).push({ kind: "c", c: { ...c, program } });
  // Planned first, then scheduled, then called, as in the source calendar.
  const order = { p: 0, s: 1, c: 2 } as const;
  for (const items of byDay.values()) items.sort((a, b) => order[a.kind] - order[b.kind]);

  // Called campaigns still show when only the requests read fails; a note says planned and scheduled are missing.
  const failed = [kkb, dkb].find((q) => q.isError);
  const requestsFailed = requests.isError;
  // Skeleton only on first load. On a month change the previous month's list stays as placeholder,
  // so the new month's grid shows dimmed (its days filter that list out) until its own list arrives.
  const loading = !kkb.data || !dkb.data || (!requests.data && !requestsFailed);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calendar"
        purpose="Campaigns by day: requests waiting for review, scheduled batches and finished calls."
        toolbar={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="size-11 sm:size-8" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="size-4" />
            </Button>
            <span className="w-36 text-center text-sm font-medium" aria-live="polite">
              {monthTitle(month)}
            </span>
            <Button variant="outline" size="icon" className="size-11 sm:size-8" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))}>
              <ChevronRight className="size-4" />
            </Button>
            {month !== today.slice(0, 7) ? (
              <Button variant="ghost" size="sm" className="h-11 sm:h-8" onClick={() => onMonth(today.slice(0, 7))}>
                Today
              </Button>
            ) : null}
          </div>
        }
      />

      <Legend />

      {requests.data ? <NeedsAttention rows={needsAttention(requests.data, today)} today={today} /> : null}

      {!failed && kkb.kaUnavailable ? <HubliUnavailableNotice /> : null}

      {failed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>The calendar could not load. Try again in a moment.</span>
            <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => { kkb.refetch(); dkb.refetch(); requests.refetch(); }}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : loading ? (
        <Skeleton className="h-[36rem] w-full rounded-xl" />
      ) : (
        <>
          {requestsFailed ? (
            <Alert>
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>Campaign requests could not load, so planned and scheduled campaigns are missing. Called campaigns are shown.</span>
                <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => requests.refetch()}>Try again</Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <div aria-busy={switching} className={cn("space-y-4 transition-opacity", switching && "pointer-events-none opacity-60")}>
            <MonthGrid month={month} today={today} byDay={byDay} />
            <Agenda byDay={byDay} today={today} switching={switching} />
          </div>
        </>
      )}
    </div>
  );
}

const chip = "block rounded px-1.5 py-0.5 text-xs leading-tight focus-visible:outline-2 focus-visible:outline-ring";
const PLANNED = "border border-dashed border-amber-500/70 bg-amber-50 dark:bg-amber-500/10";
const SCHEDULED = "border border-dashed border-primary/60";
const CALLED = "bg-accent";

/** What the three chip styles mean. */
function Legend() {
  const sample = "inline-block rounded px-1.5 py-0.5 text-xs leading-tight";
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Key:</span>
      <span className={cn(sample, PLANNED)}>Planned</span>
      <span className={cn(sample, SCHEDULED, "text-primary")}>Scheduled</span>
      <span className={cn(sample, CALLED, "text-accent-foreground")}>Called</span>
    </p>
  );
}

function Chip({ it }: { it: Item }) {
  if (it.kind === "c") {
    const { c } = it;
    const name = humanizeCampaignType(c.campaignType);
    const rate = c.totalCalls ? c.answered / c.totalCalls : null;
    return (
      <Link
        {...campaignLink(c)}
        className={cn(chip, CALLED, "hover:bg-primary/15")}
        title={`${name} (${c.program.toUpperCase()}): ${fmtInt(c.totalCalls)} rows uploaded, ${fmtPct(rate)} of them answered`}
      >
        <span className="block truncate font-medium text-accent-foreground">{name}</span>
        <span className="block truncate tabular-nums text-muted-foreground">
          {fmtInt(c.totalCalls)} {c.totalCalls === 1 ? "row" : "rows"}, {fmtPct(rate)} answered · {c.program.toUpperCase()}
        </span>
      </Link>
    );
  }
  const { r } = it;
  if (it.kind === "s") {
    const t = startTime(r.schedule);
    return (
      <div className={cn(chip, SCHEDULED)} title={`${r.batch_name}: ${t ? `starts ${t} IST, ` : ""}${contactsOf(r.contact_count)}`}>
        <span className="block truncate font-medium text-primary">{r.batch_name}</span>
        <span className="text-muted-foreground">
          {t ? `Starts ${t}, ` : "Scheduled, "}
          {contactsOf(r.contact_count)}
        </span>
      </div>
    );
  }
  return (
    <div className={cn(chip, PLANNED)} title={`Planned: ${r.batch_name}, ${statusText(r.status)}`}>
      <span className="block truncate font-medium">{r.batch_name}</span>
      <span className="text-muted-foreground">
        {statusText(r.status)}, {contactsOf(r.contact_count)}
      </span>
    </div>
  );
}

function MonthGrid({ month, today, byDay }: { month: string; today: string; byDay: Map<string, Item[]> }) {
  return (
    <div className="hidden overflow-hidden rounded-xl border bg-border lg:block">
      <div className="grid grid-cols-7 gap-px">
        {WEEKDAYS.map((w) => (
          <div key={w} className="bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
            {w}
          </div>
        ))}
        {monthGrid(month).map((day, i) => {
          const items = (day && byDay.get(day)) || [];
          return (
            <div key={day ?? `pad-${i}`} className={cn("min-h-24 bg-card p-1", !day && "bg-muted/40")}>
              {day ? (
                <>
                  <p
                    className={cn(
                      "mb-0.5 inline-flex size-5 items-center justify-center rounded-full text-xs tabular-nums",
                      day === today ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground",
                    )}
                  >
                    {Number(day.slice(8))}
                  </p>
                  <ul className="space-y-0.5">
                    {items.slice(0, MAX_IN_CELL).map((it) => (
                      <li key={keyOf(it)}>
                        <Chip it={it} />
                      </li>
                    ))}
                  </ul>
                  {items.length > MAX_IN_CELL ? (
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className="mt-1 rounded px-1 text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {items.length - MAX_IN_CELL} more
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-72 space-y-1.5">
                        <p className="text-sm font-medium">{fmtDay(day)}</p>
                        <ul className="max-h-80 space-y-1 overflow-y-auto">
                          {items.map((it) => (
                            <li key={keyOf(it)}>
                              <Chip it={it} />
                            </li>
                          ))}
                        </ul>
                      </PopoverContent>
                    </Popover>
                  ) : null}
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Pending requests whose day has come or passed, and pending requests with no day. */
function NeedsAttention({ rows, today }: { rows: RequestRow[]; today: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, NEEDS_SHOWN);
  return (
    <Section title={`Needs attention (${rows.length})`} description="Requests still waiting for review whose day has come, or that have no day.">
      <ul className="divide-y">
        {shown.map((r) => {
          const day = requestDay(r);
          const name = r.campaign_type ? humanizeCampaignType(r.campaign_type) : r.batch_name;
          return (
            <li
              key={r.id}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm"
              aria-label={[fmtDay(day), name, r.agent_name ?? "No agent", day && day < today ? "Overdue" : null, "Waiting for review"].filter(Boolean).join(", ")}
            >
              <span className="w-24 shrink-0 font-medium tabular-nums">{fmtDay(day)}</span>
              <span className="min-w-0 flex-1 truncate">
                {name}
                <span className="hidden text-muted-foreground sm:inline">
                  {" · "}
                  {r.agent_name ?? "No agent"}
                </span>
              </span>
              {day && day < today ? (
                <span className="rounded bg-amber-100 px-1.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  Overdue
                </span>
              ) : null}
              <span className="text-xs text-muted-foreground">Waiting for review</span>
            </li>
          );
        })}
      </ul>
      {rows.length > NEEDS_SHOWN ? (
        <Button variant="link" size="sm" className="min-h-11 px-0 sm:min-h-0" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      ) : null}
    </Section>
  );
}

/** Phones: the same month as a list of days that have something on them. */
function Agenda({ byDay, today, switching }: { byDay: Map<string, Item[]>; today: string; switching: boolean }) {
  const days = agendaOrder([...byDay.keys()], today);
  if (!days.length)
    return (
      <p className="rounded-xl border bg-card p-4 text-center text-sm text-muted-foreground">{switching ? "Loading…" : "No campaigns this month."}</p>
    );
  return (
    <ol className="space-y-2 lg:hidden">
      {days.map((day) => (
        <li key={day} className="rounded-xl border bg-card p-2">
          <p className="mb-1 text-sm font-medium">
            {fmtDay(day)}
            {day === today ? <span className="ml-2 text-primary">Today</span> : null}
            {day < today ? <span className="ml-2 text-muted-foreground">Past</span> : null}
          </p>
          {/* Called chips are links: 44px tall on a phone. */}
          <ul className="space-y-1 [&_a]:flex [&_a]:min-h-11 [&_a]:flex-col [&_a]:justify-center">
            {(byDay.get(day) ?? []).map((it) => (
              <li key={keyOf(it)}>
                <Chip it={it} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
