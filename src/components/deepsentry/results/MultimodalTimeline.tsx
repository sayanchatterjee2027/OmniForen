import type { AnalysisResult, AudioSegmentScore } from "@/lib/analysis-types";
import { cn } from "@/lib/utils";

export function localIndicator(imageFake: number | null, audioFake: number | null): boolean | null {
  if (imageFake === null || audioFake === null) return null;
  return imageFake >= 50 || audioFake >= 50;
}

function statusColor(score: number | null) {
  return score === null ? "bg-muted-foreground/40" : score >= 50 ? "bg-fake" : "bg-real";
}
function coveringSegment(t: number, segments: AudioSegmentScore[]) {
  return segments.find(s => t >= s.start && t < s.end);
}
function scoreLabel(score: number | null) {
  return score === null ? "Unavailable" : `${score.toFixed(2)}% fake`;
}

export function MultimodalTimeline({ result, selected, onSelect }: { result: AnalysisResult; selected: number; onSelect: (index: number) => void }) {
  const frames = result.visual?.frameEvidence ?? [];
  const segments = result.audio?.segments ?? [];
  const duration = result.file.duration ?? 0;
  if (!(duration > 0) || !frames.length) return null;
  const frame = frames[selected] ?? frames[0]!;
  const percent = (t: number) => Math.max(0, Math.min(100, t / duration * 100));
  const audio = coveringSegment(frame.t, segments);
  const combined = localIndicator(frame.imageFake, audio?.fake ?? null);
  const scoredSeconds = segments.reduce((sum, s) => sum + Math.max(0, Math.min(duration, s.end) - Math.min(duration, s.start)), 0);
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(n => n >= duration / 6) ?? Math.ceil(duration / 21600) * 3600;
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step);
  return (
    <section className="panel print-avoid-break p-5 sm:p-6">
      <p className="eyebrow">Multimodal evidence</p>
      <h3 className="mt-1 text-xl font-semibold">Synchronized audio–video timeline</h3>
      <p className="mt-2 text-sm text-muted-foreground">Visual markers are independent still-image model scores at sampled timestamps; audio bars are scored AASIST-L windows. The local OR indicator is shown only where both are available. It does not replace the overall temporal video verdict.</p>
      <p className="mt-2 font-mono text-xs text-muted-foreground">Visual coverage: {frames.length} sampled frames · Audio coverage: {scoredSeconds.toFixed(2)}s / {duration.toFixed(2)}s of video · {segments.length} scored windows</p>
      <div className="mt-5 overflow-x-auto pb-2">
      <div className="grid min-w-[640px] grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 text-xs">
        <span>Visual frames</span>
        <div className="relative h-8 rounded bg-muted">
          {frames.map((f, i) => <button key={f.index} type="button" title={`${f.t.toFixed(2)}s — ${scoreLabel(f.imageFake)}`} aria-label={`Select visual frame at ${f.t.toFixed(2)} seconds, ${scoreLabel(f.imageFake)}`} aria-pressed={f === frame} onClick={() => onSelect(i)} className={cn("absolute top-1/2 h-3 w-3 max-w-[2.4%] -translate-x-1/2 -translate-y-1/2 rounded-full", statusColor(f.imageFake), f === frame && "z-10 ring-2 ring-primary ring-offset-2 ring-offset-background")} style={{left: `${percent(f.t)}%`}} />)}
        </div>
        <span>Audio windows</span>
        <div className="relative h-8 overflow-hidden rounded bg-muted">
          {segments.filter(s => s.start < duration).map(s => <div key={s.start} title={`${s.start.toFixed(2)}–${s.end.toFixed(2)}s — ${scoreLabel(s.fake)}`} className={cn("absolute inset-y-1 rounded-sm", statusColor(s.fake))} style={{left: `${percent(s.start)}%`, width: `${percent(s.end) - percent(s.start)}%`}} />)}
          <span className="pointer-events-none absolute inset-y-0 border-l-2 border-primary" style={{left: `${percent(frame.t)}%`}} />
        </div>
        <span>Local OR</span>
        <div className="relative h-8 rounded bg-muted">
          {frames.map((f, i) => { const flagged = localIndicator(f.imageFake, coveringSegment(f.t, segments)?.fake ?? null);
            return <button key={f.index} type="button" title={flagged === null ? "Unavailable" : flagged ? "Flagged" : "Not flagged"} aria-label={`Select local evidence at ${f.t.toFixed(2)} seconds`} onClick={() => onSelect(i)} className={cn("absolute top-1/2 h-3 w-3 max-w-[2.4%] -translate-x-1/2 -translate-y-1/2 rounded-sm", statusColor(flagged === null ? null : flagged ? 100 : 0), f === frame && "z-10 ring-2 ring-primary ring-offset-2 ring-offset-background")} style={{left: `${percent(f.t)}%`}} />;
          })}
        </div>
        <span className="text-muted-foreground">Time (s)</span>
        <div className="relative h-5 border-t border-border font-mono text-[10px] text-muted-foreground">
          {ticks.map(t => <span key={t} className={cn("absolute top-1 whitespace-nowrap", t === 0 ? "" : percent(t) > 90 ? "-translate-x-full" : "-translate-x-1/2")} style={{left: `${percent(t)}%`}}>{t}s</span>)}
        </div>
      </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {[[ "bg-real", "Not flagged" ], [ "bg-fake", "Flagged" ], [ "bg-muted-foreground/40", "Unavailable / unscored" ]].map(([color, label]) => <span key={label} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", color)} />{label}</span>)}
      </div>
      <div className="mt-4 grid gap-2 rounded-lg border border-border p-3 text-sm sm:grid-cols-3">
        <div><p className="text-xs text-muted-foreground">Frame · {frame.t.toFixed(2)}s</p><strong>{scoreLabel(frame.imageFake)}</strong></div>
        <div><p className="text-xs text-muted-foreground">Audio window</p><strong>{scoreLabel(audio?.fake ?? null)}</strong></div>
        <div><p className="text-xs text-muted-foreground">Local OR indicator</p><strong>{combined === null ? "Unavailable" : combined ? "Flagged" : "Not flagged"}</strong></div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Only sampled frames and actual audio windows are scored. Any unscored tail or missing audio is not marked authentic. Select a marker to inspect the matching visual explanation.</p>
    </section>
  );
}
