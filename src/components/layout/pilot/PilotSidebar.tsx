import { PilotLogo } from "./PilotLogo";
import { PilotNavList } from "./PilotNavList";

export function PilotSidebar() {
  return (
    <aside className="hidden w-60 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
      <div className="px-4 pb-3 pt-4">
        <PilotLogo />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto px-3 pb-3">
        <PilotNavList />
      </nav>
    </aside>
  );
}

