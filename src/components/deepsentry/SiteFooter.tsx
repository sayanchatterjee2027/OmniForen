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
    </footer>
  );
}
