import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { termOf } from "@/lib/glossary";
import { TermInfo } from "@/components/explain/TermInfo";

export function Panel({
  title,
  term,
  description,
  action,
  className,
  children,
}: {
  title?: string;
  /** Glossary id: puts the (i) definition next to the title. */
  term?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = term ? termOf(term) : undefined;
  return (
    <div className={cn("rounded-xl border bg-card p-5", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            {title && (
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                {t && <TermInfo term={t} />}
              </div>
            )}
            {description && (
              <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
