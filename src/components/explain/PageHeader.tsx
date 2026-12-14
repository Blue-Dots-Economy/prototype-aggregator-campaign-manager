import type { ReactNode } from "react";
import { SOURCE_LABEL, type Source } from "@/lib/glossary";
import { useExplain } from "./ExplainContext";

/**
 * One header per page: what the page is for, where its numbers come from, actions on the right
 * and filters underneath. Pages space it from their content with `space-y-4`.
 */
export function PageHeader({
  title,
  purpose,
  sources,
  asOf,
  actions,
  toolbar,
  legacy,
}: {
  title: ReactNode;
  /** One line: the question this page answers. */
  purpose: ReactNode;
  /** Systems the numbers on this page come from. */
  sources?: Source[];
  /** Freshness line, e.g. "Updated 14m ago". */
  asOf?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  /** What every login except the pilot sees instead: the page's header as it was before. */
  legacy?: ReactNode;
}) {
  const explain = useExplain();
  if (!explain && legacy !== undefined) return <>{legacy}</>;
  return (
    <header className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold leading-tight text-foreground sm:text-2xl">{title}</h1>
          {explain && <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{purpose}</p>}
          {explain && (sources?.length || asOf) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {sources?.length ? `Data: ${sources.map((s) => SOURCE_LABEL[s]).join(", ")}` : null}
              {sources?.length && asOf ? " · " : null}
              {asOf}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {toolbar}
    </header>
  );
}
