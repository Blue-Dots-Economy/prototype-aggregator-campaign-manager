import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { prefersDark, useTheme } from "@/lib/theme";

/** Light and dark switch, kept in this browser. The icon is the look you switch to: a sun in dark mode, a moon in light mode. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const dark = prefersDark(theme);
  return (
    <Button type="button" variant="ghost" size="icon" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => setTheme(dark ? "light" : "dark")} className="h-11 w-11 shrink-0 md:h-9 md:w-9">
      {/* Picked by CSS, so the icon always matches the page on screen. */}
      <Sun className="hidden dark:block" aria-hidden />
      <Moon className="dark:hidden" aria-hidden />
    </Button>
  );
}
