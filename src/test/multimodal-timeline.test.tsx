import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MultimodalTimeline, localIndicator } from "@/components/deepsentry/results/MultimodalTimeline";
import { HeatmapViewer } from "@/components/deepsentry/results/HeatmapViewer";
import type { AnalysisResult, VisualResult } from "@/lib/analysis-types";

describe("synchronized evidence", () => {
  it("does not treat missing evidence as authentic or combine sequence scores", () => {
    expect(localIndicator(null, 90)).toBeNull();
    expect(localIndicator(90, null)).toBeNull();
    expect(localIndicator(49, 49)).toBe(false);
    expect(localIndicator(50, 10)).toBe(true);
    expect(localIndicator(10, 50)).toBe(true);
  });
  it("uses the selected frame rather than reusing the first heatmap", () => {
    const h = { original: "first-original", heat: "first-pixel", ela: "first-ela", width: 640, height: 480, regions: [], frameLabel: null, modelHeat: "first-model" };
    const first = { t: 1, index: 0, heatmap: h, ela: 10, noise: 20, forensic: 30, imageFake: 90 };
    const second = { ...first, t: 7, index: 4, imageFake: 10, heatmap: { ...h, original: "second-original", heat: "second-pixel", modelHeat: null } };
    const visual = { heatmap: h, ela: 10, noise: 20, temporal: null, frameEvidence: [first, second] } as unknown as VisualResult;
    const html = renderToStaticMarkup(<HeatmapViewer visual={visual} selected={1} onSelect={() => {}} />);
    expect(html).toContain("second-original");
    expect(html).not.toContain("first-model");
    expect(html).toContain("7.00s");
    const result = { file: { duration: 10 }, visual, audio: { segments: [{ start: 0, end: 4, fake: 90 }] } } as unknown as AnalysisResult;
    expect(renderToStaticMarkup(<MultimodalTimeline result={result} selected={1} onSelect={() => {}} />)).toContain("Unavailable");
  });
});
