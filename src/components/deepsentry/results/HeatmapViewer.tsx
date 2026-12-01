import { useState } from "react";
import { Eye, Flame, ScanLine, Layers } from "lucide-react";
import type { VisualResult } from "@/lib/analysis-types";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Mode = "model" | "heat" | "original" | "ela";

export function HeatmapViewer({ visual, selected = 0, onSelect }: { visual: VisualResult; selected?: number; onSelect?: (index: number) => void }) {
  const frames = visual.frameEvidence ?? [];
  const frame = frames[selected] ?? frames[0];
  const h = frame?.heatmap ?? visual.heatmap;
  const [preferredMode, setMode] = useState<Mode>(h.modelHeat ? "model" : "heat");
  const mode = preferredMode === "model" && !h.modelHeat ? "heat" : preferredMode;
  const [opacity, setOpacity] = useState(75);
  const [boxes, setBoxes] = useState(true);
  const isModel = mode === "model";
  const isOverlay = isModel || mode === "heat";
  const regions = isModel ? h.modelRegions ?? [] : mode === "heat" ? h.regions : [];
  const overlay = isModel ? h.modelHeat : mode === "heat" ? h.heat : null;
  const tabs = [
    ...(h.modelHeat ? [{ id: "model" as const, label: "Grad-CAM", icon: Flame }] : []),
    { id: "heat" as const, label: "Pixel heatmap", icon: Layers },
    { id: "original" as const, label: "Original", icon: Eye },
    { id: "ela" as const, label: "Error levels", icon: ScanLine },
  ];

  return (
    <section className="panel print-avoid-break p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Visual explanation</p>
          <h3 className="mt-1 text-xl font-semibold">{isModel ? "Regions influencing the model" : mode === "heat" ? "Pixel forensic indicators" : mode === "ela" ? "Compression error levels" : "Analysed original frame"}</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {h.frameLabel ? h.frameLabel + ". " : ""}
            {isModel ? "Grad-CAM shows positive contributions to the fake-class score in the selected face, conditioned on the full video sequence when applicable. It does not locate confirmed edits." : "Pixel compression and noise indicators compare local residual patterns. Heatmap colors show relative diagnostic strength, not proof of manipulation."}
          </p>
        </div>
        <div className="no-print flex flex-wrap rounded-lg border border-border bg-secondary p-1 text-xs">
          {tabs.map(({id,label,icon:Icon}) => (
            <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
              className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors", mode === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>
      {frames.length > 1 && onSelect && (
        <div className="no-print mt-5 space-y-3 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <strong>Sampled frame {(frames.indexOf(frame!) + 1)} / {frames.length}</strong>
            <span className="font-mono text-primary">{frame?.t.toFixed(2)}s</span>
          </div>
          <Slider aria-label="Evidence frame timestamp" aria-valuetext={`${frame?.t.toFixed(2)} seconds`} min={0} max={frames.length - 1} step={1} value={[frames.indexOf(frame!)]} onValueChange={v => onSelect(v[0] ?? 0)} />
          <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
            <span>{frames[0]!.t.toFixed(2)}s</span>
            <span>{frames[frames.length - 1]!.t.toFixed(2)}s</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" disabled={frames.indexOf(frame!) === 0} onClick={() => onSelect(Math.max(0, frames.indexOf(frame!) - 1))} className="rounded border border-border px-3 py-2 disabled:opacity-40">Previous</button>
            <select aria-label="Select sampled frame" value={frames.indexOf(frame!)} onChange={e => onSelect(Number(e.target.value))} className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-2 font-mono">
              {frames.map((f, i) => <option key={f.index} value={i}>Frame {i + 1} · {f.t.toFixed(2)}s</option>)}
            </select>
            <button type="button" disabled={frames.indexOf(frame!) === frames.length - 1} onClick={() => onSelect(Math.min(frames.length - 1, frames.indexOf(frame!) + 1))} className="rounded border border-border px-3 py-2 disabled:opacity-40">Next</button>
          </div>
          <p className="text-xs text-muted-foreground">Select an analyzed frame. Grad-CAM explains the video model's sequence prediction, not a separate per-frame verdict.</p>
        </div>
      )}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_220px]">
        <div className="flex items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          <div className="relative shrink-0" style={{ width: `min(100%, ${560 * h.width / h.height}px)`, aspectRatio: `${h.width} / ${h.height}` }}>
            <img src={mode === "ela" ? h.ela : h.original} alt="Analysed frame" className="absolute inset-0 h-full w-full" />
            {overlay && <img src={overlay} alt={isModel ? "Model Grad-CAM attribution" : "Pixel forensic heatmap overlay"} className="absolute inset-0 h-full w-full" style={{opacity: opacity/100}} />}
            {boxes && isOverlay && regions.map((r,i) => (
              <div key={i} className="pointer-events-none absolute rounded-sm border-2 border-fake"
                style={{left:`${r.x*100}%`,top:`${r.y*100}%`,width:`${r.w*100}%`,height:`${r.h*100}%`}}>
                <span className="absolute left-0 top-0 whitespace-nowrap rounded-br bg-fake px-1.5 py-0.5 text-[10px] text-fake-foreground">{r.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-5 text-sm">
          {isOverlay && <div>
            <div className="eyebrow mb-2">Legend</div>
            <div className="h-3 rounded-full bg-heat-legend" />
            <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
              <span>{isModel ? "Low contribution" : "Low signal"}</span>
              <span>{isModel ? "High contribution" : "High signal"}</span>
            </div>
          </div>}
          <div className="no-print">
            <div className="eyebrow mb-2">Overlay strength · {opacity}%</div>
            <Slider aria-label="Overlay strength" disabled={!isOverlay} value={[opacity]} min={0} max={100} step={5} onValueChange={v => setOpacity(v[0] ?? 75)} />
          </div>
          <label className="no-print flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Show flagged areas</span>
            <Switch aria-label="Show flagged areas" checked={boxes && isOverlay && regions.length > 0} disabled={!isOverlay || regions.length === 0} onCheckedChange={setBoxes} />
          </label>
          {isOverlay && regions.length === 0 && <p className="text-xs leading-relaxed text-muted-foreground">{isModel ? (h.modelHasSignal ? "No cells exceed the high-activation threshold." : "No positive fake-class activation was found in this face.") : "No pixel regions exceeded the anomaly threshold. A low or zero score can also reflect insufficient usable texture."}</p>}
          <div className="space-y-2 rounded-lg border border-border bg-secondary/60 p-3 text-xs">
            {isOverlay && <div className="flex justify-between gap-2"><span className="text-muted-foreground">{isModel ? "High-activation regions" : "Pixel regions"}</span><span className="tabular-nums">{regions.length}</span></div>}
            <div className="flex justify-between"><span className="text-muted-foreground">Compression anomaly</span><span>{frame?.ela ?? visual.ela}%</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Noise mismatch</span><span>{frame?.noise ?? visual.noise}%</span></div>
            {frame && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Still-image fake score</span><span>{frame.imageFake === null ? "Unavailable" : `${frame.imageFake.toFixed(2)}%`}</span></div>}
            {visual.temporal !== null && <div className="flex justify-between"><span className="text-muted-foreground">Frame flicker</span><span>{visual.temporal}%</span></div>}
          </div>
          {mode === "heat" && <p className="text-xs text-muted-foreground">Flagged pixel regions exceed 60% diagnostic strength. Noise indicators include unusually high or low local residuals; ordinary image texture can also produce signals.</p>}
          {isModel && <p className="text-xs text-muted-foreground">Flagged regions group cells at or above 70% of normalized Grad-CAM activation. This is an explanation threshold, not a detection probability or edit location.</p>}
        </div>
      </div>
      {!h.modelHeat && h.modelGradcam && <figure className="mt-5 rounded-lg border border-border p-4">
        <figcaption className="mb-3 text-sm">
          <strong>Model Grad-CAM — first detected face crop</strong>
          <p className="mt-1 text-muted-foreground">Aligned full-frame attribution is unavailable for this result. The crop explains the classifier's fake-class score, not confirmed edits.</p>
        </figcaption>
        <img src={h.modelGradcam} alt="Model Grad-CAM face crop" className="mx-auto w-full max-w-xs rounded-md" />
      </figure>}
      {!h.modelHeat && !h.modelGradcam && <p className="mt-4 text-xs text-muted-foreground">Model Grad-CAM unavailable for this selected frame. Only pixel diagnostics are shown.</p>}
    </section>
  );
}
