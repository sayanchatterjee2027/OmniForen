import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Light mode", icon: Sun },
  { value: "dark", label: "Dark mode", icon: Moon },
] as const;

export function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme>("dark");
  const latest = useRef(0);

  useEffect(() => {
    setThemeState(getTheme());
  }, []);

  const select = (next: Theme) => {
    const request = ++latest.current;
    const update = () => {
      if (request !== latest.current) return;
      setTheme(next);
      setThemeState(next);
    };
    if (next === theme) return;
    if (
      typeof document.startViewTransition === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      document.startViewTransition(() => flushSync(update));
    } else {
      update();
    }
  };

  return (
    <div role="group" aria-label="Colour theme" className="relative inline-flex shrink-0 items-center rounded-full border border-border bg-secondary/70 p-0.5">
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0.5 left-0.5 w-7 rounded-full border border-border bg-background shadow-sm motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out",
          theme === "dark" && "translate-x-full",
        )}
      />
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => select(value)}
          className={cn(
            "relative z-10 grid size-7 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:transition-colors",
            theme === value ? "text-primary" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className={cn("size-4 motion-safe:transition-transform motion-safe:duration-300", theme === value && "scale-110")} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
