import { useState } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { PilotLogo } from "./PilotLogo";
import { PilotNavList } from "./PilotNavList";
import { ThemeToggle } from "./ThemeToggle";

export function PilotMobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-9 lg:hidden" aria-label="Open menu">
          <Menu className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-72 flex-col bg-sidebar p-0 text-sidebar-foreground">
        <SheetHeader className="px-4 pb-2 pt-4">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <PilotLogo height={36} />
        </SheetHeader>
        <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto px-3 pb-3">
          <PilotNavList onNavigate={() => setOpen(false)} />
        </nav>
        <div className="border-t border-sidebar-border px-4 py-2 sm:hidden"><ThemeToggle /></div>
      </SheetContent>
    </Sheet>
  );
}

