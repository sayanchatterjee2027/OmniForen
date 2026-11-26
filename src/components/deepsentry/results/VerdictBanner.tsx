import { useId } from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AnalysisResult } from "@/lib/analysis-types";
import { TONE_SOFT, TONE_TEXT, TONE_VAR, toneFor } from "@/lib/format";
import { VERDICT_LABEL, realScore, percent, verdictFor, winningProbability } from "@/lib/scoring";
import { cn } from "@/lib/utils";

function Ring({ value, color }: { value: number; color: string }) {
  const shineId = useId();
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 128 128" className="block size-44 -rotate-90 sm:size-48" aria-hidden="true">
      <defs>
        <linearGradient id={shineId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="white" stopOpacity={0.30} />
          <stop offset="45%" stopColor="white" stopOpacity={0.10} />
          <stop offset="100%" stopColor="white" stopOpacity={0.02} />
        </linearGradient>
      </defs>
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
      <circle cx="64" cy="64" r={r} fill="none" stroke={`url(#${shineId})`} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} />
    </svg>
  );
}

function TrackVerdict({ name, fake, summary, caseId, secondary }: { name: string; fake: number; summary: string; caseId: string; secondary?: number }) {
  const tone = toneFor(fake);
  const verdict = verdictFor(fake);
  const winner = winningProbability(fake);
  const Icon = tone === "real" ? ShieldCheck : tone === "warn" ? AlertTriangle : ShieldAlert;
  return (
    <div className={cn("verdict-surface print-avoid-break rounded-xl border p-6 sm:p-8", TONE_SOFT[tone])}>
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <div className="relative shrink-0 self-center sm:self-auto">
          <Ring value={winner} color={TONE_VAR[tone]} />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <div>
              <div className={cn("whitespace-nowrap font-mono text-[28px] sm:text-[32px] font-semibold leading-none tracking-tight tabular-nums", TONE_TEXT[tone])}>{percent(winner)}%</div>
              <div className="mt-2 text-[11px] font-medium uppercase leading-tight tracking-normal text-muted-foreground">{VERDICT_LABEL[verdict]}<br />probability</div>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className={cn("flex items-center gap-2 font-mono text-xs uppercase tracking-widest", TONE_TEXT[tone])}>
            <Icon className="size-4" /> {name} verdict
          </div>
          <h2 className="mt-1 text-3xl font-semibold sm:text-4xl">{VERDICT_LABEL[verdict]}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{summary}</p>
          <div className="mt-4 flex flex-wrap gap-2 font-mono text-xs">
            <span className="verdict-glass rounded-full px-3 py-1" data-tone="real" data-selected={verdict === "real"}>
              Real {percent(realScore(fake))}%{verdict === "real" ? " · Selected" : ""}
            </span>
            <span className="verdict-glass rounded-full px-3 py-1" data-tone="fake" data-selected={verdict === "fake"}>
              Fake {percent(fake)}%{verdict === "fake" ? " · Selected" : ""}
            </span>
            <span className="verdict-glass rounded-full px-3 py-1">
              Case {caseId}
            </span>
          </div>
          {secondary !== undefined && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-sm">
              <span className="text-muted-foreground">Independent audio verdict:</span>
              <span className="verdict-glass rounded-full px-3 py-1 font-mono text-xs" data-tone={toneFor(secondary)} data-selected="true">
                {VERDICT_LABEL[verdictFor(secondary)]} · {percent(winningProbability(secondary))}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function VerdictBanner({ result }: { result: AnalysisResult }) {
  const primary = result.visual ?? result.audio;
  if (!primary) return null;
  return <TrackVerdict
    name={result.visual ? (result.file.kind === "image" ? "Image" : "Video") : "Audio"}
    fake={primary.fake}
    summary={primary.summary}
    caseId={result.caseId}
    secondary={result.visual && result.audio ? result.audio.fake : undefined}
  />;
}
