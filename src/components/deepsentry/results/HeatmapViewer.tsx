import { useState } from "react";
import { Eye, Flame, ScanLine } from "lucide-react";
import type { VisualResult } from "@/lib/analysis-types";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Mode = "heat" | "original" | "ela";

export function HeatmapViewer({ visual }: { visual: VisualResult }) {
  const [mode, setMode] = useState<Mode>("heat");
  const [opacity, setOpacity] = useState(75);
  const [boxes, setBoxes] = useState(true);
  const h = visual.heatmap;

  return (
    <section className="panel print-avoid-break p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Manipulation heatmap</p>
          <h3 className="mt-1 text-xl font-semibold">Where the edits are likely</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {h.frameLabel ? `${h.frameLabel} — the most suspicious frame. ` : ""}
            Warmer colours mark areas with stronger signs of manipulation.
          </p>
        </div>
        <div className="no-print flex rounded-lg border border-border bg-secondary p-1 text-xs">
          {(
            [
              { id: "heat", label: "Heatmap", icon: Flame },
              { id: "original", label: "Original", icon: Eye },
              { id: "ela", label: "Error levels", icon: ScanLine },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setMode(id)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors",
                mode === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_220px]">
        <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-border bg-muted" style={{ aspectRatio: `${h.width} / ${h.height}`, maxHeight: 560 }}>
          <img src={mode === "ela" ? h.ela : h.original} alt="Analysed frame" className="absolute inset-0 h-full w-full object-contain" />
          {mode === "heat" && (
            <img
              src={h.heat}
              alt="Manipulation heatmap overlay"
              className="absolute inset-0 h-full w-full object-contain"
              style={{ opacity: opacity / 100 }}
            />
          )}
          {boxes && mode !== "ela" &&
            h.regions.map((r, i) => (
              <div
                key={i}
                className="absolute rounded-sm border-2 border-fake"
                style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
              >
                <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-fake px-1.5 py-0.5 font-mono text-[10px] text-fake-foreground">
                  {r.label} · {Math.round(r.score)}%
                </span>
              </div>
            ))}
        </div>

        <div className="space-y-5 text-sm">
          <div>
            <div className="eyebrow mb-2">Legend</div>
            <div className="h-3 rounded-full bg-heat-legend" />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>clean</span>
              <span>manipulated</span>
            </div>
          </div>
          <div className="no-print">
            <div className="eyebrow mb-2">Overlay strength</div>
            <Slider value={[opacity]} min={10} max={100} step={5} onValueChange={(v) => setOpacity(v[0] ?? 75)} />
          </div>
          <label className="no-print flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Show flagged areas</span>
            <Switch checked={boxes} onCheckedChange={setBoxes} />
          </label>
          <div className="space-y-2 rounded-lg border border-border bg-secondary/60 p-3 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Flagged areas</span><span className="font-mono">{h.regions.length}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Compression anomaly</span><span className="font-mono">{visual.ela}%</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Noise mismatch</span><span className="font-mono">{visual.noise}%</span></div>
            {visual.temporal !== null && (
              <div className="flex justify-between"><span className="text-muted-foreground">Frame flicker</span><span className="font-mono">{visual.temporal}%</span></div>
            )}
          </div>
        </div>
      </div>
      {h.modelGradcam && (
        <figure className="mt-5 rounded-lg border border-border p-4">
          <figcaption className="mb-3 text-sm">
            <strong>Model Grad-CAM — first detected face crop</strong>
            <p className="mt-1 text-muted-foreground">
              Highlights the regions influencing the classifier's fake score, not confirmed edits.
              This is separate from the browser forensic heatmap above.
            </p>
          </figcaption>
          <img src={h.modelGradcam} alt="Model Grad-CAM face crop" className="mx-auto w-full max-w-xs rounded-md" />
        </figure>
      )}
    </section>
  );
}
