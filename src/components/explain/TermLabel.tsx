import { termOf } from "@/lib/glossary";
import { TermInfo } from "./TermInfo";

/** A label (table header, chart legend, inline fact) with its (i) definition. */
export function TermLabel({ id, children }: { id: string; children?: React.ReactNode }) {
  const term = termOf(id);
  if (!term) return <>{children}</>;
  return (
    <span className="inline-flex items-center gap-1">
      {children ?? term.label}
      <TermInfo term={term} />
    </span>
  );
}
