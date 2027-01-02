import { SegmentedControl } from "@/components/ui/segmented-control";
// The market map's page furniture, brought over from bluedotsdashboard so both maps look the same.
import * as React from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Inbox, Maximize2, Minimize2, RotateCw } from "lucide-react";
import { KpiStrip } from "@/components/results-home/KpiStrip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export { KpiStrip };

export function Panel({
  title,
  description,
  action,
  flush = false,
  headingLevel = 2,
  className,
  children,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  /** No padding: content (e.g. a DataTable) runs edge to edge; the title row keeps its padding. */
  flush?: boolean;
  /** h2 (default): on these pages every panel is a section under the page's h1. */
  headingLevel?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cn("rounded-xl border bg-card", flush ? "overflow-hidden" : "p-4", className)}>
      {(title || action) && (
        <div
          className={cn(
            "flex flex-wrap items-start justify-between gap-x-4 gap-y-2",
            flush ? "border-b px-4 py-3" : "mb-3",
          )}
        >
          <div>
            {title && (
              <Heading className="font-display text-base font-semibold text-brand-navy">
                {title}
              </Heading>
            )}
            {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

export type Tone = "success" | "warning" | "danger" | "neutral";
const TONE: Record<Tone, string> = {
  success: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  warning: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  danger: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30",
  neutral: "bg-muted text-muted-foreground border-border",
};

/** Status pill. Always carries a text label, so colour never stands alone. */
export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", TONE[tone])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

/** Small toggle group: one of N options, the active one reported via aria-pressed. */
export function Segmented<T extends string>(props: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<readonly [T, string]>;
  label: string;
  className?: string;
}) {
  return <SegmentedControl {...props} />;
}

/**
 * One header per page: title, optional one-line description, actions on the right, and an
 * optional toolbar (filters) underneath. Pages space it from their content with `space-y-4`.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  toolbar,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("space-y-3", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {/* A div, not a p: eyebrows can be block content (the campaign breadcrumb <nav>). */}
          {eyebrow && <div className="mb-0.5 text-xs text-muted-foreground">{eyebrow}</div>}
          <h1 className="font-display text-xl font-bold leading-tight text-brand-navy sm:text-2xl">
            {title}
          </h1>
          {description && (
            <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {toolbar}
    </header>
  );
}

/** One headline number, a cell of KpiStrip (results-home). "fact" is the smaller size. */
export function KpiCard({ label, value, footnote, size, loading, compact }: { label: string; value: ReactNode; footnote?: ReactNode; size?: "fact"; loading?: boolean; /** One line of footnote, the rest on hover (the one-screen page). */ compact?: boolean }) {
  return (
    <div className="min-w-0 bg-card p-3">
      <p className={cn("line-clamp-2 font-medium text-muted-foreground", size === "fact" ? "text-xs" : "text-sm")}>{label}</p>
      {loading ? (
        <Skeleton className="mt-1.5 h-7 w-24" />
      ) : (
        <p className={cn("mt-1 whitespace-nowrap font-display tabular-nums text-brand-navy", size === "fact" ? "text-lg font-semibold" : "text-xl font-bold sm:text-2xl")}>{value}</p>
      )}
      {footnote ? <p className={cn("mt-1.5 text-xs text-muted-foreground", compact && "mt-0.5 line-clamp-1")} title={compact && typeof footnote === "string" ? footnote : undefined}>{footnote}</p> : null}
    </div>
  );
}

export function KpiRowSkeleton() {
  return (
    <KpiStrip>
      {["Rate", "Seekers", "Jobs", "Placed"].map((l) => (
        <KpiCard key={l} label={l} value={null} loading />
      ))}
    </KpiStrip>
  );
}

/** Centered message block for empty / error / info states inside a panel or page. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: typeof Inbox;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-4 py-6 text-center",
        className,
      )}
    >
      <div className="rounded-full bg-accent p-2.5 text-primary">
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = "Couldn't load this",
  className,
}: {
  error?: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  const message = error instanceof Error ? error.message : error ? String(error) : undefined;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-4 py-8 text-center",
        className,
      )}
    >
      <div className="rounded-full bg-red-500/10 p-2.5 text-red-700 dark:text-red-400">
        <AlertTriangle className="h-5 w-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {message && <p className="max-w-md break-words text-sm text-muted-foreground">{message}</p>}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" className="h-11 md:h-8" onClick={onRetry}>
          <RotateCw className="h-4 w-4" /> Try again
        </Button>
      )}
    </div>
  );
}

/** Loading placeholder with the same frame and height as the panel it stands in for. */
export function PanelSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      className={cn("flex min-h-32 flex-col rounded-xl border bg-card p-4", className)}
    >
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-2 h-3 w-56 max-w-full" />
      <Skeleton className="mt-6 min-h-0 w-full flex-1" />
    </div>
  );
}

/** Full screen for presenting: the whole app goes full screen, so opening a market keeps it. Hidden where the browser can't. */
export function PresentButton() {
  const [can, setCan] = React.useState(false);
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    setCan(!!document.fullscreenEnabled);
    const sync = () => setOn(!!document.fullscreenElement);
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  if (!can) return null;
  return (
    <Button variant="outline" size="sm" className="min-h-11 gap-1.5 sm:min-h-0"
      onClick={() => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
      {on ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
      {on ? "Exit full screen" : "Present"}
    </Button>
  );
}

/** Keeps a failed map download (a stale chunk after a publish, a dropped network) from taking the whole page down. */
export class MapBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error("Market map could not load", e);
  }
  render() {
    return this.state.failed ? (
      <EmptyState
        icon={Inbox}
        title="The map could not load"
        description="Reload the page to try again. The numbers and tables still work."
      />
    ) : (
      this.props.children
    );
  }
}
