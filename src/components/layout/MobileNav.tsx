import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/auth/context";
import { NavList } from "./NavList";
import { BlueDotsMark } from "./BlueDotsMark";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { logout } = useAuth();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="md:hidden">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="flex w-72 flex-col bg-sidebar p-0 text-sidebar-foreground"
      >
        <SheetHeader className="px-5 pb-2 pt-5">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <BlueDotsMark caption={false} className="max-w-[170px]" />
        </SheetHeader>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
          <NavList onNavigate={() => setOpen(false)} />
        </nav>
        <div className="border-t border-sidebar-border px-5 py-4">
          <button
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate({ to: "/login" });
            }}
            className="inline-flex items-center gap-1.5 text-sm opacity-80 transition-opacity hover:opacity-100"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
