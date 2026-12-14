import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useEcosystem } from "@/components/v2/home/queries";
import { supplyByRole, type City, type RoleRow } from "@/lib/v2/city-rollup";
import { cn } from "@/lib/utils";

const num = (n: number) => n.toLocaleString("en-IN");
const TONE: Record<RoleRow["level"], string> = { "Supply gap": "text-red-700 dark:text-red-400", Borderline: "text-amber-700 dark:text-amber-400", Balanced: "", "Good supply": "text-muted-foreground" };
const TOP = 15;

/** Open positions against applications by role, from the Ecosystem jobs data. */
export function CitySupply({ city, other }: { city: City; other?: City }) {
  const q = useEcosystem(city.state, city.district);
  const oq = useEcosystem(other?.state ?? city.state, other?.district ?? city.district);
  if (q.isError) return <ErrorState title="Jobs data could not load" message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-48" />;
  const rows = supplyByRole(q.data.jobs);
  const otherRows = other && oq.data ? new Map(supplyByRole(oq.data.jobs).map((r) => [r.role.toLowerCase(), r])) : null;
  if (!rows.length) return <Panel><p className="text-sm text-muted-foreground">{`No open jobs with a role are listed for ${city.label}.`}</p></Panel>;
  return (
    <Panel title="Openings against applications" term="eco-gap" description={`Open jobs only, biggest gap first. Gap = openings minus applications. Top ${Math.min(TOP, rows.length)} of ${rows.length} roles.`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              {["Role", "Jobs", "Openings", "Applications", "Gap", "Level", ...(otherRows ? [`${other!.label} gap`] : [])].map((h) => <th key={h} scope="col" className="px-2 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.slice(0, TOP).map((r) => {
              const o = otherRows?.get(r.role.toLowerCase());
              return (
                <tr key={r.role} className="border-b last:border-0">
                  <th scope="row" className="px-2 py-2 text-left font-medium">{r.role}</th>
                  <td className="px-2 py-2">{num(r.jobs)}</td>
                  <td className="px-2 py-2">{num(r.openings)}</td>
                  <td className="px-2 py-2">{num(r.applications)}</td>
                  <td className="px-2 py-2">{num(r.gap)}</td>
                  <td className={cn("px-2 py-2 whitespace-nowrap", TONE[r.level])}>{r.level}</td>
                  {otherRows && <td className="px-2 py-2 text-muted-foreground">{o ? `${num(o.gap)}, ${o.level.toLowerCase()}` : "not listed"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
