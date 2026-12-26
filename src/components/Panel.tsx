import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { termOf } from "@/lib/glossary";
import { TermInfo } from "@/components/explain/TermInfo";
import { InfoTip } from "@/components/explain/InfoTip";

export function Panel({
  title,
  term,
  description,
  action,
  className,
  children,
  info,
}: {
  title?: string;
  /** Glossary id: puts the (i) definition next to the title. */
  term?: string;
  description?: string;
  action?: ReactNode;
  /** Plain-words meaning shown on hover of an (i) icon next to the title. */
  info?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = term ? termOf(term) : undefined;
  return (
    <div className={cn("rounded-xl border bg-card p-5", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            {title && (
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                {t && <TermInfo term={t} />}
                {info && title ? <InfoTip label={title}>{info}</InfoTip> : null}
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
