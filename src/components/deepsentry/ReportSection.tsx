import { ExternalLink, FileSearch, Phone, ShieldAlert, Siren } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CYBERCRIME_PORTAL } from "@/lib/portal";

const STEPS = [
  { icon: FileSearch, title: "Scan the file", body: "Upload the suspicious video, audio or photo above to get scores and a printable evidence report." },
  { icon: ShieldAlert, title: "Save your evidence", body: "Keep the original file, the link where you found it, screenshots and the DeepSentry report." },
  { icon: Siren, title: "File a complaint", body: "Choose “Report Cyber Crime” on the portal, sign in with your mobile number and attach your evidence." },
];

export function ReportSection() {
  return (
    <section id="report" className="no-print scroll-mt-20 border-t border-border/60 bg-panel/40">
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <p className="eyebrow text-fake">Report a deepfake</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-bold sm:text-4xl">
          Report it to the {CYBERCRIME_PORTAL.name}.
        </h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Run by the {CYBERCRIME_PORTAL.agency}. DeepSentry doesn't file anything for you — use the portal or call the
          helpline yourself.
        </p>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="rounded-xl border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <Icon className="size-6 text-fake" />
                <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild variant="report" size="lg">
            <a href={CYBERCRIME_PORTAL.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> Open cybercrime.gov.in
            </a>
          </Button>
          <Button asChild variant="panel" size="lg">
            <a href={`tel:${CYBERCRIME_PORTAL.helpline}`}>
              <Phone /> Call {CYBERCRIME_PORTAL.helpline}
            </a>
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Lost money to fraud? Call {CYBERCRIME_PORTAL.helpline} immediately. If someone is in danger, call 112.
        </p>
      </div>
    </section>
  );
}
