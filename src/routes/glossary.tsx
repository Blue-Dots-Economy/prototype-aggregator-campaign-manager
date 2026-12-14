import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/explain/PageHeader";
import { SOURCE_LABEL, TERMS, type Term } from "@/lib/glossary";

export const Route = createFileRoute("/glossary")({
  head: () => ({ meta: [{ title: "Definitions | Blue Dots Dashboard" }] }),
  component: Glossary,
});

function Glossary() {
  const areas = new Map<string, Term[]>();
  for (const t of TERMS) areas.set(t.area, [...(areas.get(t.area) ?? []), t]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Definitions"
        purpose="What every number on this dashboard counts, how it is calculated and where it comes from."
      />
      {[...areas].map(([area, terms]) => (
        <section key={area} className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">{area}</h2>
          <dl className="divide-y rounded-lg border bg-card">
            {terms.map((t) => (
              <div key={t.id} id={t.id} className="grid gap-1 p-4 sm:grid-cols-[14rem_1fr] sm:gap-4">
                <dt className="font-medium text-foreground">{t.label}</dt>
                <dd className="space-y-1 text-sm text-muted-foreground">
                  <p className="text-foreground">{t.meaning}</p>
                  <p>{t.definition}</p>
                  {t.formula && <p><span className="font-medium text-foreground">Formula: </span>{t.formula}</p>}
                  {t.excludes && <p><span className="font-medium text-foreground">Left out: </span>{t.excludes}</p>}
                  <p className="text-xs">Source: {SOURCE_LABEL[t.source]}</p>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
