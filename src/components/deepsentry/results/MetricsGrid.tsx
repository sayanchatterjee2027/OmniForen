import type { AnalysisResult } from "@/lib/analysis-types";
import { fmtBytes, fmtDuration, toneFor } from "@/lib/format";
import { percent, realScore, verdictFor, VERDICT_LABEL, winningProbability } from "@/lib/scoring";
import { cn } from "@/lib/utils";

type Metric = { label: string; value: string; hint?: string; color?: string };

function MetricCell({ label, value, hint, color }: Metric) {
  return (
    <div className="min-w-0 rounded-lg border border-border/70 bg-secondary/25 p-3 sm:p-4">
      <dt className="text-xs font-medium leading-snug text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1.5 break-words text-lg font-semibold leading-snug tabular-nums sm:text-xl", color)}>{value}</dd>
      {hint && <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</dd>}
    </div>
  );
}

function ModelMetrics({ name, fake }: { name: string; fake: number }) {
  const verdict = verdictFor(fake);
  const tone = toneFor(fake);
  const items: Metric[] = [
    { label: "Real probability", value: percent(realScore(fake)) + "%", color: "text-real" },
    { label: "Fake probability", value: percent(fake) + "%", color: "text-fake" },
    { label: "Selected probability", value: percent(winningProbability(fake)) + "%", color: verdict === "fake" ? "text-fake" : "text-real", hint: "Higher model probability" },
  ];
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{name} model</h4>
        <span className="verdict-glass rounded-full px-3 py-1 text-xs" data-tone={tone} data-selected="true">{VERDICT_LABEL[verdict]}</span>
      </div>
      <dl className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:gap-3">
        {items.map(it => <MetricCell key={it.label} {...it} />)}
      </dl>
    </div>
  );
}

export function MetricsGrid({ result }: { result: AnalysisResult }) {
  const f = result.file;
  const items: Metric[] = [
    { label: "Processing time", value: (result.processingMs / 1000).toFixed(1) + " s", hint: "Total scan time" },
    { label: "File size", value: fmtBytes(f.size) },
    ...(f.width && f.height ? [{ label: "Resolution", value: f.width + " × " + f.height + " px" }] : []),
    ...(f.duration !== null ? [{ label: "Duration", value: fmtDuration(f.duration) }] : []),
    ...(result.visual ? [
      { label: "Model frames submitted", value: result.modelFramesAnalyzed !== undefined ? String(result.modelFramesAnalyzed) : "—", hint: "Frames sent to the trained model" },
      { label: "Pixel forensic frames", value: String(result.framesAnalyzed), hint: "Browser supporting analysis" },
    ] : []),
    ...(result.audio ? [{ label: "Source audio sample rate", value: (result.audio.sampleRate / 1000).toFixed(1) + " kHz" }] : []),
    { label: "Model status", value: result.aiNotice ? "Unavailable" : "Completed", color: result.aiNotice ? "text-warn" : "text-real" },
  ];
  return (
    <section className="panel print-avoid-break min-w-0 p-4 sm:p-6">
      <p className="eyebrow">Performance metrics</p>
      <h3 className="mt-1 text-xl font-semibold">Analysis at a glance</h3>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        {result.visual && <ModelMetrics name={f.kind === "image" ? "Image" : "Video"} fake={result.visual.fake} />}
        {result.audio && <ModelMetrics name="Audio" fake={result.audio.fake} />}
      </div>
      <div className="mt-5 border-t border-border/70 pt-5">
        <h4 className="mb-3 text-sm font-semibold">File and scan details</h4>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 sm:gap-3">
          {items.map(it => <MetricCell key={it.label} {...it} />)}
          <div className="col-span-full min-w-0 rounded-lg border border-border/70 bg-secondary/25 p-3 sm:p-4">
            <dt className="text-xs font-medium text-muted-foreground">SHA-256 file fingerprint</dt>
            <dd className="mt-1.5 break-all text-sm leading-relaxed tabular-nums select-all">{f.sha256}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
