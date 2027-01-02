import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { reportLovableError } from "../lib/lovable-error-reporting";

/** A page that failed to load, with Try again. Full screen at the root; inside the shell for a single page. */
export function PageError({ error, reset, boundary = "tanstack_page_error_component", className = "min-h-[60vh]" }: { error: unknown; reset: () => void; boundary?: string; className?: string }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary });
  }, [error, boundary]);

  return (
    <div className={`flex items-center justify-center bg-background px-4 ${className}`}>
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-md sm:min-h-0 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md sm:min-h-0 border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
