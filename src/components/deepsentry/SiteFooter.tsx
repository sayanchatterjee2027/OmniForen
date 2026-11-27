import { LockKeyhole } from "lucide-react";
import { CYBERCRIME_PORTAL } from "@/lib/portal";
import { Logo } from "./SiteHeader";

export function SiteFooter() {
  return (
    <footer className="no-print border-t border-border">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Logo />
        <p>
          Victim of a deepfake? Report at{" "}
          <a href={CYBERCRIME_PORTAL.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            cybercrime.gov.in
          </a>{" "}
          or call <a href={`tel:${CYBERCRIME_PORTAL.helpline}`} className="text-fake">{CYBERCRIME_PORTAL.helpline}</a>.
        </p>
      </div>
      <p className="mx-auto max-w-7xl px-4 pb-5 text-xs text-muted-foreground sm:px-6">
        Privacy: anonymous usage statistics may include visits, device category, country and scan outcomes, retained for up to 90 days. Uploaded media, file names and IP addresses are not stored in analytics. Enable Do Not Track or Global Privacy Control in your browser to opt out.
      </p>
      <div className="mx-auto flex max-w-7xl justify-center px-4 pb-6 sm:justify-end sm:px-6">
        <a
          href="/admin"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <LockKeyhole className="size-4" aria-hidden="true" /> Admin
        </a>
      </div>
    </footer>
  );
}
