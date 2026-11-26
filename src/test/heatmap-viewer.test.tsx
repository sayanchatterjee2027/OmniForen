import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HeatmapViewer } from "@/components/deepsentry/results/HeatmapViewer";
import type { VisualResult } from "@/lib/analysis-types";

const visual = { ela: 0, noise: 0, temporal: null, heatmap: {
  original: "data:image/jpeg;base64,original", heat: "data:image/png;base64,pixel",
  ela: "data:image/jpeg;base64,ela", width: 640, height: 480, regions: [], frameLabel: null,
  modelHeat: "data:image/png;base64,model", modelRegions: [], modelHasSignal: false,
} } as unknown as VisualResult;
describe("heatmap controls", () => {
  it("defaults to genuine model attribution and explains zero flags", () => {
    const html = renderToStaticMarkup(<HeatmapViewer visual={visual} />);
    expect(html).toContain("Model Grad-CAM attribution");
    expect(html).toContain("No positive fake-class activation");
    expect(html).toContain("disabled");
  });
  it("shows actual activation boxes when available", () => {
    const html = renderToStaticMarkup(<HeatmapViewer visual={{...visual,heatmap:{...visual.heatmap,modelHasSignal:true,modelRegions:[{x:.1,y:.2,w:.3,h:.4,label:"High activation",score:100}]}}} />);
    expect(html).toContain("High activation");
    expect(html).toContain("left:10%");
    expect(html).not.toContain("No positive fake-class activation");
  });
});
