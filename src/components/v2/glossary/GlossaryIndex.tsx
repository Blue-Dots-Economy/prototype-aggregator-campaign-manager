import { useEffect, useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { SOURCE_LABEL, TERMS } from "@/lib/glossary";
import { groupTerms } from "@/lib/v2/glossary-search";
import { PageHeader } from "@/components/explain/PageHeader";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const areaId = (area: string) => "area-" + area.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Searchable index of every term. /glossary#<term-id> opens and highlights that term; every (i) links here. */
export function GlossaryIndex() {
  const hash = useRouterState({ select: (s) => s.location.hash });
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupTerms(TERMS, query), [query]);
  const count = groups.reduce((n, [, list]) => n + list.length, 0);

  // A deep link always shows its term, even when a search would hide it.
  useEffect(() => {
    if (!hash || !TERMS.some((t) => t.id === hash)) return;
    setQuery("");
    requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: "center" }));
  }, [hash]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Definitions"
        purpose="What every number on this dashboard counts, in plain words first, with how it is worked out folded underneath."
        toolbar={
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. pickup, applied, drafts" aria-label="Search definitions" className="pl-9" />
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Areas" className="lg:sticky lg:top-4 lg:self-start">
          <p className="mb-2 text-xs text-muted-foreground">{count.toLocaleString("en-IN")} of {TERMS.length.toLocaleString("en-IN")} terms</p>
          <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
            {groups.map(([area, list]) => (
              <li key={area}>
                <a href={`#${areaId(area)}`} className="flex justify-between gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  <span>{area}</span><span className="text-xs">{list.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          {groups.length === 0 && (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No definition mentions "{query}". Try a shorter word.</p>
          )}
          {groups.map(([area, list]) => (
            <section key={area} id={areaId(area)} aria-labelledby={`${areaId(area)}-h`} className="scroll-mt-4 space-y-2">
              <h2 id={`${areaId(area)}-h`} className="text-sm font-semibold">{area}</h2>
              <ul className="divide-y rounded-lg border bg-card">
                {list.map((t) => (
                  <li key={t.id} id={t.id} className={cn("scroll-mt-4 p-4", hash === t.id && "bg-primary/5 ring-2 ring-inset ring-primary")}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <h3 className="font-medium">{t.label}</h3>
                      <a href={`#${t.id}`} className="text-xs text-muted-foreground hover:underline" aria-label={`Link to ${t.label}`}>#{t.id}</a>
                    </div>
                    <p className="mt-1 text-sm">{t.meaning}</p>
                    <details open={hash === t.id || undefined} className="mt-2 text-sm text-muted-foreground">
                      <summary className="cursor-pointer text-xs font-medium hover:text-foreground">How it is counted</summary>
                      <div className="mt-2 space-y-1">
                        <p>{t.definition}</p>
                        {t.formula && <p><span className="font-medium text-foreground">Formula: </span>{t.formula}</p>}
                        {t.excludes && <p><span className="font-medium text-foreground">Left out: </span>{t.excludes}</p>}
                        <p className="text-xs">Source: {SOURCE_LABEL[t.source]}</p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
