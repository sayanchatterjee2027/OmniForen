import { useState } from "react";
import { flushSync } from "react-dom";
import { Check, Copy, ExternalLink, Phone, Printer, Siren } from "lucide-react";
import { toast } from "sonner";
import type { AnalysisResult } from "@/lib/analysis-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { CYBERCRIME_PORTAL } from "@/lib/portal";
import { printReport } from "@/lib/print";
import { buildIncidentSummary } from "@/lib/report-text";

export function CybercrimeDialog({ result }: { result: AnalysisResult }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const printEvidence = () => {
    flushSync(() => setOpen(false));
    // Let the dialog exit animation and scroll lock finish before printing.
    window.setTimeout(printReport, 300);
  };
  const summary = buildIncidentSummary(result);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      toast.success("Incident summary copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy — select the text and copy it manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="report" size="lg">
          <Siren /> Report to Cybercrime
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Report this deepfake</DialogTitle>
          <DialogDescription>
            File a complaint on India's {CYBERCRIME_PORTAL.name} ({CYBERCRIME_PORTAL.agency}). DeepSentry
            doesn't send anything for you — follow these three steps.
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-5">
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-mono text-xs text-primary-foreground">1</span>
            <div className="flex-1">
              <p className="font-medium">Save the evidence report</p>
              <p className="text-sm text-muted-foreground">Print it or choose “Save as PDF” to attach with your complaint, along with the original file.</p>
              <Button variant="panel" size="sm" className="mt-2" onClick={printEvidence}>
                <Printer /> Print / save PDF
              </Button>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-mono text-xs text-primary-foreground">2</span>
            <div className="flex-1">
              <p className="font-medium">Copy the incident summary</p>
              <p className="text-sm text-muted-foreground">Paste it into the complaint description and fill in the bracketed details.</p>
              <Textarea readOnly value={summary} className="mt-2 h-44 font-mono text-xs" aria-label="Incident summary" />
              <Button variant="panel" size="sm" className="mt-2" onClick={copy}>
                {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy summary"}
              </Button>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-mono text-xs text-primary-foreground">3</span>
            <div className="flex-1">
              <p className="font-medium">File on the government portal</p>
              <p className="text-sm text-muted-foreground">
                Choose “Report Cyber Crime”, sign in with your mobile number, and pick the category that fits
                (e.g. impersonation, or women/child-related content).
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild variant="report" size="sm">
                  <a href={CYBERCRIME_PORTAL.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> Open cybercrime.gov.in
                  </a>
                </Button>
                <Button asChild variant="panel" size="sm">
                  <a href={`tel:${CYBERCRIME_PORTAL.helpline}`}>
                    <Phone /> Call {CYBERCRIME_PORTAL.helpline}
                  </a>
                </Button>
              </div>
            </div>
          </li>
        </ol>
        <p className="rounded-md border border-warn/40 bg-warn/10 p-3 text-xs text-muted-foreground">
          For money lost to fraud, call {CYBERCRIME_PORTAL.helpline} immediately — the first hours matter. If someone is in
          danger, call 112.
        </p>
      </DialogContent>
    </Dialog>
  );
}
