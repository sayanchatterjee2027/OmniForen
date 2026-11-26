import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AnalysisResult } from "@/lib/analysis-types";
import { VerdictBanner } from "@/components/deepsentry/results/VerdictBanner";
import { ScoreCards, buildScoreCards } from "@/components/deepsentry/results/ScoreCards";

const fixture = {
  caseId: "DS-TEST",
  file: { kind: "video" },
  visual: { fake: 10, ai: 10, forensic: 20, summary: "Visual test" },
  audio: { fake: 90, ai: 90, acoustic: 30, summary: "Audio test" },
} as unknown as AnalysisResult;

describe("classic results layout", () => {
  it("shows a single primary video verdict and a separate audio tag", () => {
    const html = renderToStaticMarkup(<VerdictBanner result={fixture} />);
    expect(html).toContain("Video");
    expect(html).toContain("REAL");
    expect(html).toContain("Independent audio verdict");
    expect(html).toContain("FAKE");
    expect(html).toContain("90.00%");
  });
  it("retains a three-panel layout but never creates a combined score", () => {
    expect(buildScoreCards(fixture).map(c => c.fake)).toEqual([10, 90]);
    const html = renderToStaticMarkup(<ScoreCards result={fixture} />);
    expect(html).toContain("Video + audio");
    expect(html).toContain("No combined score");
    expect(html).toContain("90.00%");
  });
  it("uses the audio model as primary for audio-only media", () => {
    const html = renderToStaticMarkup(<VerdictBanner result={{...fixture, visual: null, file: {...fixture.file, kind: "audio"}}} />);
    expect(html).toContain("FAKE");
    expect(html).not.toContain("Independent audio verdict");
  });
});
