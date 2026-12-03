"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useThemeSwitch } from "@/hooks/useThemeSwitch";

export function ThemeToggle() {
  const { theme } = useTheme();
  const { toggle } = useThemeSwitch();
  const [mounted, setMounted] = React.useState(false);

  // Prevent hydration mismatch
  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="w-8 h-8 rounded-lg" />; // Placeholder
  }

  return (
    <button
      onClick={e => toggle(e)}
      className="flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-200 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 hover:bg-zinc-300 dark:hover:bg-slate-700 transition-colors"
      aria-label="Toggle theme"
    >
      {theme === "dark" ? (
        <Sun key="sun" className="ui-theme-icon h-4 w-4" />
      ) : (
        <Moon key="moon" className="ui-theme-icon h-4 w-4" />
      )}
    </button>
  );
}
