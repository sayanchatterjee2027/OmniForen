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

it("renders 30 timestamp-positioned visual and local markers and selects the last evidence frame", () => {
  const frames = Array.from({ length: 30 }, (_, index) => ({
    index, t: (index + .5) / 10, imageFake: index % 2 ? 80 : 20,
    ela: 0, noise: 0, forensic: 0,
    heatmap: { original: `original-${index}`, heat: `pixel-${index}`, ela: `ela-${index}`, modelHeat: `gradcam-${index}`, width: 640, height: 480, regions: [], frameLabel: null },
  }));
  const visual = { heatmap: frames[0]!.heatmap, ela: 0, noise: 0, temporal: null, frameEvidence: frames } as unknown as VisualResult;
  const result = { file: { duration: 3 }, visual, audio: { segments: [{ start: 0, end: 3, fake: 10 }] } } as unknown as AnalysisResult;
  const timeline = renderToStaticMarkup(<MultimodalTimeline result={result} selected={29} onSelect={() => {}} />);
  expect(timeline.match(/aria-label="Select visual frame at /g)).toHaveLength(30);
  expect(timeline.match(/aria-label="Select local evidence at /g)).toHaveLength(30);
  expect(timeline).toContain("30 sampled frames");
  expect(timeline).toContain("2.95s");
  const viewer = renderToStaticMarkup(<HeatmapViewer visual={visual} selected={29} onSelect={() => {}} />);
  expect(viewer).toContain("30 / 30");
  expect(viewer).toContain("original-29");
  expect(viewer).toContain("gradcam-29");
  expect(viewer).not.toContain('src="gradcam-0"');
});
