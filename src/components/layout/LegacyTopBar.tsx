import { Upload, Rocket, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProgram } from "@/programs/context";
import { registry } from "@/programs/registry";
import { useAuth } from "@/auth/context";
import { canSyncSnapshot, isDistrictReadOnly, isResultsPilot } from "@/auth/permissions";
import { Link, useRouterState } from "@tanstack/react-router";
import { LegacyMobileNav as MobileNav } from "./LegacyMobileNav";
import { AccountMenu } from "./AccountMenu";
import { ThemeToggle } from "./pilot/ThemeToggle";
import {
  useSyncProgram,
  useProgramSyncInfo,
  useAutoFreshness,
} from "@/programs/useProgramAggregates";
import { ConcurrencyChip } from "@/components/ConcurrencyChip";

export function LegacyTopBar() {
  const { config: picked } = useProgram();
  const { session } = useAuth();
  // A voicera login only ever reads KKB, whatever program is remembered.
  const config = session?.role === "voicera" ? registry.kkb : picked;
  // The Results pilot login sees only /results, so no launch buttons.
  const canDirectLaunch = session?.role === "admin" && !isResultsPilot(session?.email);
  const readOnly = isDistrictReadOnly(session?.role) || session?.role === "voicera";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Samadhan logins open only People & Jobs and Users: no program, sync or concurrency there.
  const isUserOverview = pathname === "/user-level-analysis" || session?.role === "samadhan";
  const sync = useSyncProgram(config.id);
  // The bar hides sync info on /user-level-analysis, so skip the read there.
  const query = useProgramSyncInfo(config.id, !isUserOverview);
  const lastSynced = query.data?.lastSyncedAt ?? null;

  // On-load freshness: kick off a silent background sync if the snapshot is stale.
  const autoSync = useAutoFreshness(config.id, lastSynced, query.isSuccess);
  const isSyncing = sync.isPending || autoSync.isPending;

  const ageMs = lastSynced ? Date.now() - new Date(lastSynced).getTime() : null;
  const stale = ageMs !== null && ageMs > 60 * 60_000; // > 1 hour
  const ago = lastSynced ? timeAgo(lastSynced) : "never";

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-6 sm:py-5 border-b bg-background">
      <MobileNav />
      {!isUserOverview && (
        <div className="hidden sm:block">
          <p className="text-sm text-muted-foreground">
            Here's how {config.label} is performing
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
        {!isUserOverview && (
          <>
            <ConcurrencyChip />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft text-brand px-3 py-1 text-xs font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              {config.label} program
            </span>
            <span
              className={`text-xs ${
                isSyncing
                  ? "text-muted-foreground"
                  : stale
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
              }`}
              title={lastSynced ?? "Never synced"}
            >
              {isSyncing ? "Updating…" : `Updated ${ago}`}
            </span>
            {canSyncSnapshot(session?.role, session?.district) && <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => sync.mutate({ force: true })}
              disabled={isSyncing}
              title={`Last synced ${ago}`}
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
              {isSyncing ? "Syncing…" : "Refresh"}
            </Button>}
            {canDirectLaunch && (
              <Button asChild variant="outline" size="sm" className="hidden gap-1.5 sm:inline-flex">
                <Link to="/launch"><Upload className="h-4 w-4" /> Upload CSV</Link>
              </Button>
            )}
            {!readOnly && canDirectLaunch && <Button asChild size="sm" className="gap-1.5 bg-brand text-brand-foreground hover:bg-brand/90">
              <Link to="/launch"><Rocket className="h-4 w-4" /> Launch campaign</Link>
            </Button>}
          </>
        )}
        {!pathname.startsWith("/atlas") && <ThemeToggle />}
        <AccountMenu />
      </div>
    </header>
  );
}

function timeAgo(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
