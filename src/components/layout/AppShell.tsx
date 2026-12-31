import { useEffect, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { setForcedDark, useTheme } from "@/lib/theme";
import { useAuth } from "@/auth/context";
import { isResultsPilot } from "@/auth/permissions";
import { LegacySidebar } from "./LegacySidebar";
import { LegacyTopBar } from "./LegacyTopBar";
import { PilotSidebar } from "./pilot/PilotSidebar";
import { PilotTopBar } from "./pilot/PilotTopBar";
import { Toaster } from "@/components/ui/sonner";

const SKIP = "sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground";

export function AppShell({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const pilot = isResultsPilot(session?.email);
  const { setTheme } = useTheme();
  // ATLAS has its own dark palette, so the light choice waits outside it.
  const darkOnly = useRouterState({ select: (s) => s.location.pathname.startsWith("/atlas") });
  // Every login opens dark and can switch, except the pilot, who gets the bluedotsdashboard palette and opens light.
  useEffect(() => {
    document.documentElement.classList.toggle("bd-pilot", pilot);
    if (pilot) {
      let stored: string | null = null;
      try { stored = window.localStorage.getItem("rozgar-theme"); } catch { /* storage blocked */ }
      if (!stored) setTheme("light"); // bluedotsdashboard opens light
    }
    setForcedDark(darkOnly);
    // Leaving the shell (sign out) goes back to the dark default of the sign-in page and other logins.
    return () => { document.documentElement.classList.remove("bd-pilot"); setForcedDark(true); };
  }, [pilot, darkOnly, setTheme]);
  if (pilot) {
    return (
      <div className="flex min-h-screen w-full bg-background">
        <a href="#main-content" className={SKIP}>Skip to content</a>
        <PilotSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <PilotTopBar />
          <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-5 lg:px-6">{children}</main>
        </div>
        <Toaster position="top-right" />
      </div>
    );
  }
  return (
    <div className="flex min-h-screen w-full bg-background">
      <a href="#main-content" className={SKIP}>Skip to content</a>
      <LegacySidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <LegacyTopBar />
        <main id="main-content" className="flex-1 px-3 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>
      <Toaster position="top-right" />
    </div>
  );
}

