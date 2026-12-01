import { describe, expect, it } from "vitest";
import { parseCustomBackendReply } from "./custom-backend.server";

const imgInput = { kind: "image" as const, frames: ["data:image/jpeg;base64,x"], audio: null };
const audioInput = { kind: "audio" as const, frames: [], audio: "UklGRg==" };

describe("parseCustomBackendReply", () => {
  it("accepts a 0-1 fake_probability and normalises to 0-100", () => {
    const r = parseCustomBackendReply({ fake_probability: 0.87 }, imgInput);
    expect(r.visual?.fakeProbability).toBe(87);
  });

  it("accepts a 0-100 score directly", () => {
    const r = parseCustomBackendReply({ score: 42 }, imgInput);
    expect(r.visual?.fakeProbability).toBe(42);
  });

  it("maps label + confidence (fake) to a high score", () => {
    const r = parseCustomBackendReply({ label: "fake", confidence: 0.9 }, imgInput);
    expect(r.visual?.fakeProbability).toBe(90);
  });

  it("maps label + confidence (real) to a low score", () => {
    const r = parseCustomBackendReply({ label: "real", confidence: 0.8 }, imgInput);
    expect(r.visual?.fakeProbability).toBe(20);
  });

  it("reads nested visual and audio sections with per-frame scores", () => {
    const r = parseCustomBackendReply(
      {
        visual: { fake_probability: 70, frame_scores: [10, 80], summary: "face seam" },
        audio: { fake_probability: 0.3, summary: "natural prosody" },
      },
      { kind: "video", frames: ["data:image/jpeg;base64,a", "data:image/jpeg;base64,b"], audio: "UklGRg==" },
    );
    expect(r.visual?.fakeProbability).toBe(70);
    expect(r.visual?.frameScores).toEqual([10, 80]);
    expect(r.visual?.summary).toBe("face seam");
    expect(r.audio?.fakeProbability).toBe(30);
  });

  it("returns null visual when no frames were sent", () => {
    const r = parseCustomBackendReply({ fake_probability: 0.5 }, audioInput);
    expect(r.visual).toBeNull();
    expect(r.audio?.fakeProbability).toBe(50);
  });

  it("throws when the reply is not an object", () => {
    expect(() => parseCustomBackendReply("nope", imgInput)).toThrow();
  });
});


describe("DeepSentry FastAPI replies", () => {
  it("reads the trained model fractional fake probability and Grad-CAM", () => {
    const r = parseCustomBackendReply(
      { visual: { fake: 0.73, real: 0.27 }, audio: null, gradcam: "data:image/jpeg;base64,abc" },
      imgInput,
    );
    expect(r.visual?.fakeProbability).toBe(73);
    expect(r.visual?.modelGradcam).toBe("data:image/jpeg;base64,abc");
  });
  it("rejects missing or invalid trained model probabilities rather than reporting real", () => {
    expect(() => parseCustomBackendReply({ visual: null }, imgInput)).toThrow();
    expect(() => parseCustomBackendReply({ visual: { fake: 1.5 } }, imgInput)).toThrow();
    expect(() => parseCustomBackendReply({ visual: {} }, imgInput)).toThrow();
  });
});

it("keeps disagreeing model probabilities separate without requiring any final score", () => {
  const input = { kind: "video" as const, frames: ["data:image/jpeg;base64,x"], audio: "UklGRg==" };
  const response = { visual: { fake: 0.1, label: "REAL" }, audio: { fake: 0.9, label: "DEEPFAKE" } };
  const result = parseCustomBackendReply(response, input);
  expect(result.visual?.fakeProbability).toBe(10);
  expect(result.audio?.fakeProbability).toBe(90);
  expect(result).not.toHaveProperty("modelFinal");
  expect(parseCustomBackendReply({ ...response, final: { fake: 0.81 } }, input)).toEqual(result);
});

it("preserves valid model attribution coordinates and rejects malformed grids", () => {
  const box = { x: .2, y: .1, w: .4, h: .6 };
  const visual = { fake: .73, gradcam_map: [[0,.8],[.3,1]], gradcam_box: box };
  expect(parseCustomBackendReply({visual},imgInput).visual?.modelAttribution).toEqual({map:visual.gradcam_map,box});
  expect(parseCustomBackendReply({visual:{...visual,gradcam_map:[[2]]}},imgInput).visual?.modelAttribution).toBeNull();
});

it("parses indexed frame evidence and real audio intervals without inventing missing scores", () => {
  const input = { kind: "video" as const, frames: Array(30).fill("data:image/jpeg;base64,x"), audio: "UklGRg==" };
  const box = { x: .2, y: .1, w: .4, h: .6 };
  const result = parseCustomBackendReply({
    visual: { fake: .4, frame_evidence: [
      { index: 4, fake: .8, gradcam_map: [[.2, 1]], gradcam_box: box },
      { index: 8, fake: null }, { index: 30, fake: .9 }
    ] },
    audio: { fake: .7, segments: [{ start: 0, end: 4.0375, fake: .7 }, { start: 4, end: 3, fake: .5 }] }
  }, input);
  expect(result.visual?.frameEvidence).toEqual([
    { index: 4, fake: 80, attribution: { map: [[.2, 1]], box } },
    { index: 8, fake: null, attribution: null },
  ]);
  expect(result.audio?.segments).toEqual([{ start: 0, end: 4.0375, fake: 70 }]);
  expect(result.visual?.fakeProbability).toBe(40);
});


it("accepts the larger eight-window transport without changing window timestamps", () => {
  const segments = Array.from({length: 8}, (_, i) => ({start: i * 4.0375, end: (i + 1) * 4.0375, fake: .2}));
  const result = parseCustomBackendReply({audio: {fake: .2, segments}}, audioInput);
  expect(result.audio?.segments).toHaveLength(8);
  expect(result.audio?.segments?.at(-1)?.end).toBe(32.3);
});
