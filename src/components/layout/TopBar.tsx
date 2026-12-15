import { RefreshCw } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useProgram } from "@/programs/context";
import { useAuth } from "@/auth/context";
import {
  useSyncProgram,
  useProgramAggregates,
  useAutoFreshness,
} from "@/programs/useProgramAggregates";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import { PilotSyncLabel } from "@/components/layout/PilotSyncLabel";
import { cn } from "@/lib/utils";
import { MobileNav } from "./MobileNav";
import { AccountMenu } from "./AccountMenu";
import { titleFor } from "./nav";

// Sync status and Refresh only where the program snapshot is on screen, so other pages
// don't load the aggregates (or start a background sync) just for the header. Elsewhere Refresh
// stays in place, disabled, so the bar looks the same on every page.
const SNAPSHOT_PAGE = (p: string) => p === "/" || p === "/campaigns" || p.startsWith("/campaigns/");

export function TopBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { session } = useAuth();
  const role = session?.role;
  const pilot = isBlueDotsV2Pilot(session?.email);

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-5 lg:px-6">
      <MobileNav />
      {/* Phones show where they are next to the menu; wide screens have the sidebar for that. */}
      <p className="min-w-0 flex-1 truncate text-sm font-medium md:sr-only">{titleFor(pathname, session?.email)}</p>
      {/* Same controls, same order, on every page: program, sync, account. The concurrency chip lives on the Campaigns tab strip. */}
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        {role !== "voicera" && <ProgramSwitch locked={pathname === "/user-level-analysis"} />}
        {SNAPSHOT_PAGE(pathname) ? (
          <SyncStatus pilot={pilot} canRefresh={role !== "voicera"} />
        ) : (
          role !== "voicera" && (
            <Button variant="ghost" size="icon" className="h-8 w-8" disabled aria-label="Refresh data" title="Refresh works on Campaigns pages">
              <RefreshCw className="h-4 w-4" />
            </Button>
          )
        )}
        <AccountMenu />
      </div>
    </header>
  );
}

function ProgramSwitch({ locked }: { locked: boolean }) {
  const { programId, setProgramId } = useProgram();
  return (
    <div
      role="group"
      aria-label="Select program"
      title={locked ? "Program filter doesn't apply on My Bluedots" : undefined}
      className="inline-flex rounded-md bg-muted p-0.5"
    >
      {(["kkb", "dkb"] as const).map((id) => (
        <button
          key={id}
          onClick={() => setProgramId(id)}
          disabled={locked}
          aria-pressed={programId === id}
          aria-label={`Show ${id.toUpperCase()} program`}
          className={cn(
            "rounded px-2.5 py-1 text-xs font-medium uppercase tracking-wide transition-colors",
            programId === id
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
            locked && "pointer-events-none cursor-not-allowed opacity-40",
          )}
        >
          {id}
        </button>
      ))}
    </div>
  );
}

function SyncStatus({ pilot, canRefresh }: { pilot: boolean; canRefresh: boolean }) {
  const { config } = useProgram();
  const sync = useSyncProgram(config.id);
  const query = useProgramAggregates(config);
  const lastSynced = query.data?.lastSyncedAt ?? null;

  // On-load freshness: kick off a silent background sync if the snapshot is stale.
  const autoSync = useAutoFreshness(config.id, lastSynced, query.isSuccess);
  const isSyncing = sync.isPending || autoSync.isPending;

  const ageMs = lastSynced ? Date.now() - new Date(lastSynced).getTime() : null;
  const stale = ageMs !== null && ageMs > 60 * 60_000; // > 1 hour
  const ago = lastSynced ? timeAgo(lastSynced) : "never";

  return (
    <>
      <span className="hidden sm:inline">
        {pilot ? (
          <PilotSyncLabel programId={config.id} syncing={isSyncing} />
        ) : (
          <span
            className={`text-xs ${
              !isSyncing && stale ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"
            }`}
            title={lastSynced ?? "Never synced"}
          >
            {isSyncing ? "Updating…" : `Updated ${ago}`}
          </span>
        )}
      </span>
      {canRefresh && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => sync.mutate({ force: true })}
          disabled={isSyncing}
          title={`Refresh · last synced ${ago}`}
          aria-label="Refresh data"
        >
          <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
        </Button>
      )}
    </>
  );
}

function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
