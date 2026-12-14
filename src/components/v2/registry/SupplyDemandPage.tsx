import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle } from "lucide-react";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/explain/PageHeader";
import { FreshnessChip } from "@/components/v2/FreshnessChip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GAP_LEVEL_CLASSES, fmtDate } from "@/components/ecosystem/ecosystemHelpers";
import { fetchEcosystemData } from "@/lib/ecosystem.functions";
import { fetchSeekerRoles } from "@/lib/v2/registry-data.functions";
import { rankGaps, readingLine } from "@/lib/v2/registry-supply";
import { CITY_INSTANCE, cityFor, type City } from "@/lib/v2/registry-city";
import { CitySelect } from "./CitySelect";

const fmt = (n: number, digits = 0) => n.toLocaleString("en-IN", { maximumFractionDigits: digits });
// The jobs source names Hubli-Dharwad's district "Hubli".
const JOBS_DISTRICT: Record<City, string> = { Ghaziabad: "Ghaziabad", "Hubli-Dharwad": "Hubli" };
const MAX_ROWS = 100;

export function SupplyDemandPage() {
  const { session } = useAuth();
  const [city, setCity] = useState<City>(() => cityFor(session?.district));
  const instance = CITY_INSTANCE[city];

  const jobsFn = useServerFn(fetchEcosystemData);
  const jobs = useQuery({ queryKey: ["ecosystem", instance, JOBS_DISTRICT[city]], queryFn: () => jobsFn({ data: { state: instance, district: JOBS_DISTRICT[city] } }), staleTime: 5 * 60_000 });
  const rolesFn = useServerFn(fetchSeekerRoles);
  const roles = useQuery({ queryKey: ["seeker-roles", instance], queryFn: () => rolesFn({ data: { instance } }), staleTime: 5 * 60_000, retry: false });

  const rows = useMemo(() => (jobs.data && roles.data ? rankGaps(jobs.data.jobs, roles.data.roles) : []), [jobs.data, roles.data]);
  const openings = rows.reduce((s, r) => s + r.openings, 0);
  const vagueOpenings = rows.filter((r) => r.vague).reduce((s, r) => s + r.openings, 0);
  const newestPost = useMemo(() => {
    const times = (jobs.data?.jobs ?? []).map((j) => Date.parse(j.posted_date)).filter(Number.isFinite);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
  }, [jobs.data]);

  const failed = jobs.isError || roles.isError;
  const ready = jobs.data && roles.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supply and demand"
        purpose="Where open positions and seekers do not meet, by role, ranked by seekers per opening."
        sources={["mastersheet"]}
        asOf={<FreshnessChip sources={[{ label: "Jobs source", at: jobs.data?.lastSyncedAt ?? null }, { label: "Blue Dots registry", at: roles.data?.asOf ?? null }]} />}
        toolbar={<CitySelect value={city} onChange={setCity} coverage={`Seekers: ${instance} instance (includes out-of-region)`} />}
      />

      {failed ? (
        <Card className="p-6 text-sm text-muted-foreground">
          {jobs.isError ? "Couldn't read the jobs source." : "Couldn't read seekers from the Blue Dots registry."}{" "}
          <Button variant="link" size="sm" onClick={() => { void jobs.refetch(); void roles.refetch(); }}>Retry</Button>
        </Card>
      ) : !ready ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Reading jobs and seekers…</Card>
      ) : (
        <>
          <section className="space-y-1">
            <p className="text-base font-medium">{readingLine(rows)}</p>
            <p className="text-sm text-muted-foreground">
              {fmt(openings)} open positions across {fmt(rows.length)} roles, {fmt(roles.data.liveSeekers)} live seekers.
              {vagueOpenings > 0 && ` ${fmt(vagueOpenings)} open positions (${fmt((vagueOpenings / openings) * 100)}%) have a vague role and cannot be matched well.`}
              {newestPost && ` Newest job posted ${fmtDate(newestPost)}.`}
            </p>
            {jobs.data.districtUnmapped && <p className="text-sm text-amber-700 dark:text-amber-400">The jobs source has no rows mapped to {city}.</p>}
          </section>

          <Card className="overflow-x-auto p-0">
            <Table className="min-w-[720px]" aria-label="Open positions vs seekers by role">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-right">#</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Areas</TableHead>
                  <TableHead className="text-right">Open positions</TableHead>
                  <TableHead className="text-right">Seekers wanting it</TableHead>
                  <TableHead className="text-right">Seekers per opening</TableHead>
                  <TableHead>Gap level</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!rows.length && <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">No open positions in this source.</TableCell></TableRow>}
                {rows.slice(0, MAX_ROWS).map((r, i) => (
                  <TableRow key={r.key}>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{i + 1}</TableCell>
                    <TableCell className="font-medium">
                      {r.role}
                      {r.vague && <Badge variant="outline" className="ml-2 border-amber-500/40 text-amber-700 dark:text-amber-400">Vague role</Badge>}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{r.areas.length ? r.areas.join(", ") : "Not recorded"}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(r.openings)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(r.seekers)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmt(r.ratio, 1)}
                      {r.openings < 30 && <span className="ml-1 text-xs text-muted-foreground">thin (n={r.openings})</span>}
                    </TableCell>
                    <TableCell><Badge variant="outline" className={GAP_LEVEL_CLASSES[r.level]}>{r.level}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          {rows.length > MAX_ROWS && <p className="text-xs text-muted-foreground">Showing the {MAX_ROWS} biggest gaps of {fmt(rows.length)} roles.</p>}
          <p className="text-xs text-muted-foreground">
            Seekers wanting it = live Blue Dots seekers whose wanted role matches the job role word for word (drafts left out). Gap level: under 1 seeker per opening is a supply gap, 1 to 2 borderline, 2 to 5 balanced, 5 to 10 good supply, 10 or more excellent. Areas come from the jobs source; seeker area is not recorded.
          </p>
        </>
      )}
    </div>
  );
}
