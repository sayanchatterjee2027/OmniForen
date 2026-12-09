import { ShieldCheck, Siren } from "lucide-react";
import { CYBERCRIME_PORTAL } from "@/lib/portal";
import { ThemeToggle } from "./ThemeToggle";

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-md border border-primary/40 bg-primary/10 text-primary">
        <ShieldCheck className="size-4.5" />
      </span>
      <span className="font-display text-lg font-bold tracking-tight text-foreground">
        Omni<span className="text-primary">Foren</span>
      </span>
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 max-[380px]:h-auto max-[380px]:flex-wrap max-[380px]:gap-y-2 max-[380px]:py-2">
        <a href="#top" aria-label="OmniForen home">
          <Logo />
        </a>
        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <a href="#analyze" className="hover:text-foreground">Analyze</a>
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#report" className="hover:text-foreground">Report a deepfake</a>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <a
            href="#report"
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground md:hidden"
          >
            Report
          </a>
          <a
            href={`tel:${CYBERCRIME_PORTAL.helpline}`}
            className="flex items-center gap-2 rounded-md border border-fake/40 bg-fake/10 px-3 py-1.5 font-mono text-xs text-fake"
          >
            <Siren className="size-3.5" /> <span className="hidden sm:inline">Cyber helpline</span> {CYBERCRIME_PORTAL.helpline}
          </a>
        </div>
      </div>
    </header>
  );
}
