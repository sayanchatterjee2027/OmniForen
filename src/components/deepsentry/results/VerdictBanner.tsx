import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AnalysisResult } from "@/lib/analysis-types";
import { TONE_SOFT, TONE_TEXT, TONE_VAR, toneFor } from "@/lib/format";
import { VERDICT_LABEL, realScore, percent, verdictFor, winningProbability } from "@/lib/scoring";
import { cn } from "@/lib/utils";

function Ring({ value, color }: { value: number; color: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 128 128" className="size-36 -rotate-90">
      <circle cx="64" cy="64" r={r} fill="none" stroke="var(--border)" strokeWidth="10" />
      <circle
        cx="64"
        cy="64"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${(value / 100) * c} ${c}`}
      />
    </svg>
  );
}

function TrackVerdict({ name, fake, summary, caseId }: { name: string; fake: number; summary: string; caseId: string }) {
  const tone = toneFor(fake);
  const verdict = verdictFor(fake);
  const winner = winningProbability(fake);
  const Icon = tone === "real" ? ShieldCheck : tone === "warn" ? AlertTriangle : ShieldAlert;
  return (
    <div className={cn("print-avoid-break rounded-xl border p-6 sm:p-8", TONE_SOFT[tone])}>
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <div className="relative shrink-0">
          <Ring value={winner} color={TONE_VAR[tone]} />
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <div className={cn("font-display text-4xl font-bold", TONE_TEXT[tone])}>{percent(winner)}%</div>
              <div className="eyebrow">{VERDICT_LABEL[verdict]} probability</div>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className={cn("flex items-center gap-2 font-mono text-xs uppercase tracking-widest", TONE_TEXT[tone])}>
            <Icon className="size-4" /> {name} verdict
          </div>
          <h2 className="mt-1 text-3xl font-bold sm:text-4xl">{VERDICT_LABEL[verdict]}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{summary}</p>
          <div className="mt-4 flex flex-wrap gap-2 font-mono text-xs">
            <span className={cn("rounded-full border border-real/40 px-3 py-1 text-real", verdict === "real" ? "bg-real/20 font-bold ring-2 ring-real/40" : "bg-real/5")}>
              Real {percent(realScore(fake))}%{verdict === "real" ? " · Selected" : ""}
            </span>
            <span className={cn("rounded-full border border-fake/40 px-3 py-1 text-fake", verdict === "fake" ? "bg-fake/20 font-bold ring-2 ring-fake/40" : "bg-fake/5")}>
              Fake {percent(fake)}%{verdict === "fake" ? " · Selected" : ""}
            </span>
            <span className="rounded-full border border-border bg-secondary px-3 py-1 text-muted-foreground">
              Selected probability {percent(winner)}%
            </span>
            <span className="rounded-full border border-border bg-secondary px-3 py-1 text-muted-foreground">
              Case {caseId}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function VerdictBanner({ result }: { result: AnalysisResult }) {
  return (
    <div className="space-y-4">
      {result.visual && <TrackVerdict name={result.file.kind === "image" ? "Image" : "Video"} fake={result.visual.fake} summary={result.visual.summary} caseId={result.caseId} />}
      {result.audio && <TrackVerdict name="Audio" fake={result.audio.fake} summary={result.audio.summary} caseId={result.caseId} />}
      {result.visual && result.audio && <p className="text-sm text-muted-foreground">Visual and audio results are independent. No combined verdict is calculated.</p>}
    </div>
  );
}
