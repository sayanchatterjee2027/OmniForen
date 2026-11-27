import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AnalysisResult } from "@/lib/analysis-types";
import { VerdictBanner } from "@/components/deepsentry/results/VerdictBanner";
import { audiovisualVerdict } from "@/lib/scoring";
import { ScoreCards, buildScoreCards } from "@/components/deepsentry/results/ScoreCards";

const fixture = {
  caseId: "DS-TEST",
  file: { kind: "video" },
  visual: { fake: 10, ai: 10, forensic: 20, summary: "Visual test" },
  audio: { fake: 90, ai: 90, acoustic: 30, summary: "Audio test" },
} as unknown as AnalysisResult;

describe("rule-based audiovisual verdict", () => {
  it.each([
    [10, 5, "real", "Likely authentic"],
    [98, 95, "fake", "Suspected audiovisual fake"],
    [98, 5, "fake", "Suspected visual fake"],
    [5, 98, "fake", "Suspected audio fake"],
    [50, 49.99, "fake", "Suspected visual fake"],
  ] as const)("classifies visual %s and audio %s", (v, a, verdict, subtitle) => {
    const result = {...fixture, visual: {...fixture.visual!, fake: v}, audio: {...fixture.audio!, fake: a}};
    expect(audiovisualVerdict(result)).toEqual({verdict, subtitle});
    const html = renderToStaticMarkup(<VerdictBanner result={result} />);
    expect(html).toContain(subtitle);
    expect(html).not.toMatch(/\d+(?:\.\d+)?%/);
  });
  it("does not combine missing audio or standalone media", () => {
    const visualOnly = {...fixture, audio: null};
    expect(audiovisualVerdict(visualOnly)).toBeNull();
    expect(renderToStaticMarkup(<VerdictBanner result={visualOnly} />)).toContain("Visual only");
    expect(audiovisualVerdict({...fixture, file: {...fixture.file, kind: "image"}})).toBeNull();
  });
  it("rejects invalid model scores", () => {
    expect(audiovisualVerdict({...fixture, audio: {...fixture.audio!, fake: NaN}})?.verdict).toBe("suspicious");
  });
});

describe("classic results layout", () => {
  it("shows overall FAKE without percentages for authentic visuals with fake audio", () => {
    const html = renderToStaticMarkup(<VerdictBanner result={fixture} />);
    expect(html).toContain("Overall video verdict");
    expect(html).toContain("Suspected audio fake");
    expect(html).toMatch(/<h2[^>]*>FAKE<\/h2>/);
    expect(html).not.toContain("probability");
    expect(html).not.toMatch(/\d+(?:\.\d+)?%/);
    expect(renderToStaticMarkup(<ScoreCards result={fixture} />)).toContain("90.00%");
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
    expect(html).toContain("90.00%");
    expect(html).not.toContain("Overall video verdict");
  });
});
