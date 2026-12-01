import { describe, expect, it, vi } from "vitest";
import { analyzeFullAudio, CHUNK_SAMPLES, MODEL_WINDOW_SAMPLES, planAudioChunks, type AIFn } from "./audio-inference";
import { AI_RATE } from "./audio";
import type { AudioAIResult } from "../analysis-types";

describe("full audio inference", () => {
  it("aligns all chunks to model windows and includes the final short tail", () => {
    const n = AI_RATE * 44;
    expect(planAudioChunks(n)).toEqual([
      { start: 0, end: CHUNK_SAMPLES },
      { start: CHUNK_SAMPLES, end: n },
    ]);
    expect(planAudioChunks(CHUNK_SAMPLES + 2000)).toEqual([{ start: 0, end: CHUNK_SAMPLES + 2000 }]);
    expect(() => planAudioChunks(1000)).toThrow("too short");
  });
  it("requests visual inference once and computes the global mean of actual windows", async () => {
    const n = AI_RATE * 44;
    const frames = Array(30).fill("data:image/jpeg;base64," + "x".repeat(39977));
    const calls: Parameters<AIFn>[0][] = [];
    const ai: AIFn = vi.fn(async input => {
      calls.push(input);
      const bytes = atob(input.audio!);
      const length = (bytes.length - 44) / 2;
      const segments = [];
      for (let start = 0; length - start >= MODEL_WINDOW_SAMPLES / 4; start += MODEL_WINDOW_SAMPLES) {
        segments.push({ start: start / AI_RATE, end: Math.min(length, start + MODEL_WINDOW_SAMPLES) / AI_RATE, fake: calls.length === 2 ? 90 : 10 });
      }
      return { visual: input.kind === "video" ? { fakeProbability: 23, frameScores: [], artifacts: [], regions: [], keyFrame: 0, summary: "" } : null,
        audio: { fakeProbability: segments[0]!.fake, segments, artifacts: [], summary: "", transcriptSnippet: "" } as AudioAIResult, notice: null };
    });
    const result = await analyzeFullAudio("video", frames, new Float32Array(n), ai);
    expect(calls.map(c => c.kind)).toEqual(["video", "audio"]);
    expect(calls[0]!.frames).toEqual(frames);
    expect(calls.slice(1).every(c => !c.frames.length)).toBe(true);
    expect(calls.every(c => c.audio!.length < 2_500_000 && JSON.stringify(c).length < 4 * 1024 * 1024)).toBe(true);
    expect(result.visual?.fakeProbability).toBe(23);
    expect(result.audio?.segments).toHaveLength(11);
    expect(result.audio?.segments?.[8]?.start).toBe(32.3);
    expect(result.audio?.segments?.at(-1)?.end).toBe(44);
    expect(result.audio?.fakeProbability).toBeCloseTo((8 * 10 + 3 * 90) / 11);
  });
  it("does not report a partial verdict when a later chunk fails", async () => {
    const samples = new Float32Array(CHUNK_SAMPLES + MODEL_WINDOW_SAMPLES);
    let calls = 0;
    const ai: AIFn = async () => {
      if (++calls === 2) return { visual: null, audio: null, notice: "failed" };
      const segments = Array.from({ length: CHUNK_SAMPLES / MODEL_WINDOW_SAMPLES }, (_, i) => ({ start: i * MODEL_WINDOW_SAMPLES / AI_RATE, end: (i + 1) * MODEL_WINDOW_SAMPLES / AI_RATE, fake: 20 }));
      return { visual: null, audio: { fakeProbability: 20, segments, artifacts: [], summary: "", transcriptSnippet: "" }, notice: null };
    };
    await expect(analyzeFullAudio("audio", [], samples, ai)).rejects.toThrow("failed");
  });
  it("rejects missing or invented window timestamps", async () => {
    const ai: AIFn = async () => ({ visual: null, audio: { fakeProbability: 0, segments: [{ start: 1, end: 4.0375, fake: 0 }], artifacts: [], summary: "", transcriptSnippet: "" }, notice: null });
    await expect(analyzeFullAudio("audio", [], new Float32Array(MODEL_WINDOW_SAMPLES), ai)).rejects.toThrow("invalid window");
  });
});
