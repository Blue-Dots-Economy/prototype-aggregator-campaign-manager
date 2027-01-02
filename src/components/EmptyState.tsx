import { Link } from "@tanstack/react-router";
import { Database, FilterX } from "lucide-react";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/auth/context";

export type EmptyReason = "no_connections" | "no_snapshot" | "no_results";

export interface NoDataStateProps {
  reason?: EmptyReason;
  onClearFilters?: () => void;
}

export function NoDataState({ reason = "no_connections", onClearFilters }: NoDataStateProps) {
  const { session } = useAuth();
  if (reason === "no_results") {
    return (
      <Panel title="No data for the selected filters">
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="rounded-full bg-brand-soft p-3 text-brand">
            <FilterX className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted-foreground max-w-md">
            No calls match the current filters. Try a different date range{onClearFilters ? " or clear the filters" : ""}.
          </p>
          {onClearFilters && (
            <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={onClearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </Panel>
    );
  }

  if (reason === "no_snapshot") {
    return (
      <Panel title="No data yet">
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="rounded-full bg-brand-soft p-3 text-brand">
            <Database className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted-foreground max-w-md">
            No snapshot available yet. A sync will populate KPIs, charts and call rows shortly.
          </p>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="No data yet">
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <div className="rounded-full bg-brand-soft p-3 text-brand">
          <Database className="h-6 w-6" />
        </div>
        {session?.role === "admin" ? (
          <p className="text-sm text-muted-foreground max-w-md">
            No data yet — connect a sheet in{" "}
            <Link to="/settings" className="text-brand underline">
              Settings
            </Link>{" "}
            to start seeing live KPIs, charts and call rows here.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground max-w-md">
            No data yet. An admin needs to connect a data source before KPIs, charts and call rows show here.
          </p>
        )}
      </div>
    </Panel>
  );
}

export function ErrorState({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <Panel title={title}>
      <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={onRetry}>Retry</Button>
      </div>
    </Panel>
  );
}

export function LoadingState() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-xl lg:col-span-2" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
