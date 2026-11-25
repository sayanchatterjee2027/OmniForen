import { Siren } from "lucide-react";
import { CYBERCRIME_PORTAL } from "@/lib/portal";
import { ThemeToggle } from "./ThemeToggle";

export function Logo() {
  return (
    <div className="flex items-center gap-3 sm:gap-4" aria-label="Deepfake Detection Lab">
      <svg
        viewBox="0 0 160 176"
        role="img"
        aria-hidden="true"
        className="h-12 w-[44px] shrink-0 sm:h-14 sm:w-[52px]"
        fill="none"
      >
        <path d="M80 3 151 44v88l-71 41L9 132V44L80 3Z" fill="#101827" stroke="#243348" strokeWidth="3" />
        <path d="M80 17 139 51v74l-59 34-59-34V51l59-34Z" stroke="#00C7B5" strokeWidth="2" strokeDasharray="6 5" />
        <path d="m80 47 32 18v37L80 121l-32-19V65l32-18Z" stroke="#D8E3EE" strokeWidth="1.5" />
        <path d="m80 47 0 37 32-19M80 84 48 65m32 19v37m0-37 32 18" stroke="#D8E3EE" strokeWidth="1.5" />
        <path d="m48 65 32-18 32 18-32 19-32-19Z" stroke="#D8E3EE" strokeWidth="1.5" />
        <path d="M48 65v37l32 19 32-19V65" stroke="#00C7B5" strokeWidth="1.4" opacity=".8" />
        <path d="m64 88 12 12 23-25" stroke="#F7FAFC" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="80" cy="47" r="4" fill="#29B6F6" />
        <circle cx="48" cy="65" r="4" fill="#00C99A" />
        <circle cx="112" cy="65" r="4" fill="#F59E0B" />
        <circle cx="48" cy="102" r="4" fill="#00C99A" />
        <circle cx="112" cy="102" r="4" fill="#F59E0B" />
        <circle cx="80" cy="121" r="4" fill="#00C99A" />
      </svg>
      <span className="flex min-w-0 flex-col leading-none">
        <span className="font-sans text-[clamp(1rem,2.1vw,1.65rem)] font-normal tracking-[0.17em] text-foreground">
          DEEPFAKE
        </span>
        <span className="mt-1.5 whitespace-nowrap font-sans text-[clamp(.72rem,1.45vw,1.18rem)] font-medium tracking-[0.25em] text-primary">
          DETECTION LAB
        </span>
      </span>
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-border/60 bg-background/95 backdrop-blur">
      <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6">
        <a href="#top" aria-label="Deepfake Detection Lab home" className="min-w-0">
          <Logo />
        </a>
        <nav className="hidden items-center gap-7 text-sm text-muted-foreground lg:flex">
          <a href="#analyze" className="hover:text-foreground">Analyze</a>
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#report" className="hover:text-foreground">Report a deepfake</a>
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <a
            href="#report"
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground lg:hidden"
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
