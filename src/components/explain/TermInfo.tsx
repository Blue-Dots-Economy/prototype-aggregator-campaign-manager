import { Info } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SOURCE_LABEL, type Term } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import { useExplain } from "./ExplainContext";

/** (i) button that opens the full definition of a number. */
export function TermInfo({ term, className }: { term: Term; className?: string }) {
  if (!useExplain()) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`What "${term.label}" means`}
          className={cn(
            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Info className="h-3.5 w-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-2 text-sm">
        <p className="font-medium text-foreground">{term.label}</p>
        <p className="text-muted-foreground">{term.definition}</p>
        {term.formula && (
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">Formula: </span>
            {term.formula}
          </p>
        )}
        {term.excludes && (
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">Left out: </span>
            {term.excludes}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Source: {SOURCE_LABEL[term.source]} ·{" "}
          <Link to="/glossary" hash={term.id} className="underline underline-offset-2">
            All definitions
          </Link>
        </p>
      </PopoverContent>
    </Popover>
  );
}
