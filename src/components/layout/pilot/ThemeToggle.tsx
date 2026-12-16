import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveDark, useTheme } from "@/lib/theme";

/** Light or dark, kept in this browser. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const dark = resolveDark(theme);
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const Icon = dark ? Sun : Moon;
  return (
    <Button variant="ghost" size="icon" className="size-9" title={label} aria-label={label} onClick={() => setTheme(dark ? "light" : "dark")}>
      <Icon className="size-4" aria-hidden />
    </Button>
  );
}

