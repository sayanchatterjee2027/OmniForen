import type { AnalysisResult } from "@/lib/analysis-types";
import { fmtBytes, fmtDuration } from "@/lib/format";
import { realScore, percent } from "@/lib/scoring";

export function MetricsGrid({ result }: { result: AnalysisResult }) {
  const f = result.file;
  const items: { label: string; value: string; hint?: string }[] = [
    { label: "Fake probability", value: `${percent(result.combined)}%` },
    { label: "Real probability", value: `${percent(realScore(result.combined))}%` },
    { label: "Decision margin", value: `${result.confidence}%`, hint: "Distance from a 50/50 call" },
    {
      label: "Supporting signal agreement",
      value: result.agreement === null ? "—" : `${result.agreement}%`,
      hint: "Diagnostic only; not used in verdict",
    },
    { label: "Frames analysed", value: result.framesAnalyzed ? String(result.framesAnalyzed) : "—" },
    { label: "Processing time", value: `${(result.processingMs / 1000).toFixed(1)}s` },
    { label: "Resolution", value: f.width && f.height ? `${f.width}×${f.height}` : "—" },
    { label: "Duration", value: fmtDuration(f.duration) },
    { label: "Audio sample rate", value: result.audio ? `${(result.audio.sampleRate / 1000).toFixed(1)} kHz` : "—" },
    { label: "File size", value: fmtBytes(f.size) },
    { label: "Trained model", value: result.aiNotice ? "Unavailable" : "Completed" },
    { label: "SHA-256", value: `${f.sha256.slice(0, 12)}…`, hint: "File fingerprint for evidence" },
  ];
  return (
    <section className="panel print-avoid-break p-5 sm:p-6">
      <p className="eyebrow">Performance metrics</p>
      <h3 className="mt-1 text-xl font-semibold">Analysis at a glance</h3>
      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {items.map((it) => (
          <div key={it.label} className="bg-panel p-4">
            <dt className="text-xs text-muted-foreground">{it.label}</dt>
            <dd className="mt-1 font-mono text-lg font-medium">{it.value}</dd>
            {it.hint && <dd className="mt-0.5 text-[11px] text-muted-foreground/80">{it.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
