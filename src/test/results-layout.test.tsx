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
  it("retains a three-panel layout with categorical modality agreement", () => {
    expect(buildScoreCards(fixture).map(c => c.fake)).toEqual([10, 90]);
    const html = renderToStaticMarkup(<ScoreCards result={fixture} />);
    expect(html).toContain("Modality Agreement");
    expect(html).toContain("DISAGREEMENT");
    expect(html).toContain("Possible audio manipulation detected while visuals are not flagged.");
    expect(html).not.toContain("Video + audio");
    expect(html).toContain("90.00%");
  });
  it.each([
    [10, 5, "AGREEMENT", "Neither model flags manipulation"],
    [90, 95, "AGREEMENT", "Both models flag possible manipulation"],
    [95, 5, "DISAGREEMENT", "Possible visual manipulation"],
    [5, 95, "DISAGREEMENT", "Possible audio manipulation"],
    [10, NaN, "INCONCLUSIVE", "Agreement cannot be assessed"],
  ] as const)("shows agreement for visual %s and audio %s", (v, a, status, description) => {
    const html = renderToStaticMarkup(<ScoreCards result={{...fixture, visual: {...fixture.visual!, fake: v}, audio: {...fixture.audio!, fake: a}}} />);
    expect(html).toContain(status);
    expect(html).toContain(description);
  });
  it("does not show modality agreement without both video tracks", () => {
    expect(renderToStaticMarkup(<ScoreCards result={{...fixture, audio: null}} />)).not.toContain("Modality Agreement");
    expect(renderToStaticMarkup(<ScoreCards result={{...fixture, visual: null, file: {...fixture.file, kind: "audio"}}} />)).not.toContain("Modality Agreement");
  });
  it("uses the audio model as primary for audio-only media", () => {
    const html = renderToStaticMarkup(<VerdictBanner result={{...fixture, visual: null, file: {...fixture.file, kind: "audio"}}} />);
    expect(html).toContain("FAKE");
    expect(html).toContain("90.00%");
    expect(html).not.toContain("Overall video verdict");
  });
});
