import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AnalysisResult } from "@/lib/analysis-types";
import { MetricsGrid } from "@/components/deepsentry/results/MetricsGrid";

const result = {
  file: { kind: "video", size: 1024, width: 1920, height: 1080, duration: 10, sha256: "a".repeat(64) },
  visual: { fake: 98.73 },
  audio: { fake: 9.29, sampleRate: 44100 },
  framesAnalyzed: 8, modelFramesAnalyzed: 30, processingMs: 12400, aiNotice: null,
} as unknown as AnalysisResult;

describe("analysis at a glance", () => {
  it("shows both model results independently and actual frame counts", () => {
    const html = renderToStaticMarkup(<MetricsGrid result={result} />);
    for (const value of ["Video model", "Audio model", "98.73%", "90.71%", "FAKE", "REAL", "Model frames submitted", ">30<", "Pixel forensic frames", ">8<", "44.1 kHz", "1920 × 1080 px", "a".repeat(64)]) expect(html).toContain(value);
    expect(html).not.toContain("combined");
  });
  it("omits non-applicable visual metrics on audio-only results", () => {
    const html = renderToStaticMarkup(<MetricsGrid result={{...result, visual:null, file:{...result.file, kind:"audio",width:null,height:null}}} />);
    expect(html).toContain("Audio model");
    expect(html).not.toContain("Model frames submitted");
    expect(html).not.toContain("Resolution");
  });
});
