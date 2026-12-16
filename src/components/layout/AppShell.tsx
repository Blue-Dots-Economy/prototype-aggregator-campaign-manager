import { useEffect, type ReactNode } from "react";
import { setForcedDark } from "@/lib/theme";
import { LegacySidebar } from "./LegacySidebar";
import { LegacyTopBar } from "./LegacyTopBar";
import { Toaster } from "@/components/ui/sonner";

export function AppShell({ children }: { children: ReactNode }) {
  // Every login is dark only.
  useEffect(() => { setForcedDark(true); }, []);
  return (
    <div className="flex min-h-screen w-full bg-background">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground">Skip to content</a>
      <LegacySidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <LegacyTopBar />
        <main id="main-content" className="flex-1 px-3 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>
      <Toaster position="top-right" />
    </div>
  );
}
