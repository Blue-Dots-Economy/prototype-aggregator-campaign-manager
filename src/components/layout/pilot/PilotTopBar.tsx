import { useRouterState } from "@tanstack/react-router";
import { AccountMenu } from "../AccountMenu";
import { PilotMobileNav } from "./PilotMobileNav";
import { ThemeToggle } from "./ThemeToggle";
import { pilotTitleFor } from "./pilot-nav";

export function PilotTopBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-5 lg:px-6">
      <PilotMobileNav />
      {/* Phones show where they are next to the menu; wide screens have the sidebar for that. */}
      <p className="min-w-0 flex-1 truncate text-sm font-medium lg:sr-only">{pilotTitleFor(pathname)}</p>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <span className="hidden sm:contents"><ThemeToggle /></span>
        <AccountMenu />
      </div>
    </header>
  );
}

