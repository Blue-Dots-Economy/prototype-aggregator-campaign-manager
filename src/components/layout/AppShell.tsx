import { useEffect, type ReactNode } from "react";
import { hasStoredTheme, useTheme } from "@/lib/theme";
import { useAuth } from "@/auth/context";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import { ExplainContext } from "@/components/explain/ExplainContext";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { LegacySidebar } from "./LegacySidebar";
import { SectionTabs } from "./SectionTabs";
import { LegacyTopBar } from "./LegacyTopBar";
import { Toaster } from "@/components/ui/sonner";

// The pilot login gets the new layout and number explanations; every other login keeps the previous layout.
export function AppShell({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const pilot = isBlueDotsV2Pilot(session?.email);
  const { setTheme } = useTheme();
  // Light by default for the pilot only; an explicit choice in Settings always wins.
  useEffect(() => { if (pilot && !hasStoredTheme()) setTheme("light"); }, [pilot]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ExplainContext.Provider value={pilot}>
      <div className="flex min-h-screen w-full bg-background">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground">Skip to content</a>
        {pilot ? <Sidebar /> : <LegacySidebar />}
        <div className="flex-1 flex flex-col min-w-0">
          {pilot ? <TopBar /> : <LegacyTopBar />}
          <main id="main-content" className={pilot ? "mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-5 lg:px-6" : "flex-1 px-6 py-6"}>{pilot && <SectionTabs />}{children}</main>
        </div>
        <Toaster position="top-right" />
      </div>
    </ExplainContext.Provider>
  );
}
