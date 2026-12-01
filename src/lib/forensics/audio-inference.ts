import type { AIResponse, AudioAIResult, AudioSegmentScore, MediaKind } from "../analysis-types";
import { AI_RATE, encodeWavBase64 } from "./audio";

// Match the unchanged backend: 64,600 samples, no overlap, zero padding,
// and discard only a final partial window shorter than one quarter.
export const MODEL_WINDOW_SAMPLES = 64600;
const MIN_WINDOW_SAMPLES = MODEL_WINDOW_SAMPLES / 4;
// Eight windows fit below the existing 2.5M-character audio and 4MiB
// request limits even with all 30 bounded JPEGs. No window size changes.
export const CHUNK_SAMPLES = MODEL_WINDOW_SAMPLES * 8;

export type ModelInput = { kind: MediaKind; frames: string[]; audio: string | null };
export type AIFn = (input: ModelInput) => Promise<AIResponse>;

export function planAudioChunks(totalSamples: number): { start: number; end: number }[] {
  if (!Number.isSafeInteger(totalSamples) || totalSamples < MIN_WINDOW_SAMPLES) {
    throw new Error("Audio is too short for AASIST-L (minimum about one second).");
  }
  const chunks: { start: number; end: number }[] = [];
  for (let start = 0; start < totalSamples;) {
    let end = Math.min(totalSamples, start + CHUNK_SAMPLES);
    // Include the final short tail in the preceding request, rather than
    // submit a separate clip that the existing detector would reject.
    if (totalSamples - end < MIN_WINDOW_SAMPLES) end = totalSamples;
    chunks.push({ start, end });
    start = end;
  }
  return chunks;
}

function validatedSegments(audio: AudioAIResult | null, start: number, length: number): AudioSegmentScore[] {
  const expected = Math.floor(length / MODEL_WINDOW_SAMPLES) +
    (length % MODEL_WINDOW_SAMPLES >= MIN_WINDOW_SAMPLES ? 1 : 0);
  const segments = audio?.segments;
  if (!segments || segments.length !== expected || expected === 0) {
    throw new Error("Audio model did not return all expected window scores.");
  }
  return segments.map((segment, i) => {
    const localStart = i * MODEL_WINDOW_SAMPLES;
    const localEnd = Math.min(length, localStart + MODEL_WINDOW_SAMPLES);
    if (!Number.isFinite(segment.fake) || segment.fake < 0 || segment.fake > 100 ||
        !Number.isFinite(segment.start) || !Number.isFinite(segment.end) ||
        Math.abs(segment.start * AI_RATE - localStart) > 1e-4 ||
        Math.abs(segment.end * AI_RATE - localEnd) > 1e-4) {
      throw new Error("Audio model returned invalid window timestamps or scores.");
    }
    return { start: (start + localStart) / AI_RATE, end: (start + localEnd) / AI_RATE, fake: segment.fake };
  });
}

/** Submit bounded sequential requests, preserving the original full-track window mean. */
export async function analyzeFullAudio(kind: MediaKind, frames: string[], samples: Float32Array | null, ai: AIFn): Promise<AIResponse> {
  if (!samples) return ai({ kind, frames, audio: null });
  const chunks = planAudioChunks(samples.length);
  const segments: AudioSegmentScore[] = [];
  let visual: AIResponse["visual"] = null;
  let firstAudio: AudioAIResult | null = null;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const response = await ai({
      kind: i === 0 ? kind : "audio",
      frames: i === 0 ? frames : [],
      audio: encodeWavBase64(samples.subarray(chunk.start, chunk.end), AI_RATE),
    });
    if (response.notice || !response.audio || (i === 0 && kind === "video" && !response.visual)) {
      throw new Error(response.notice ?? "Required trained-model prediction is unavailable.");
    }
    if (i === 0) { visual = response.visual; firstAudio = response.audio; }
    segments.push(...validatedSegments(response.audio, chunk.start, chunk.end - chunk.start));
  }
  const fakeProbability = segments.reduce((sum, segment) => sum + segment.fake, 0) / segments.length;
  return {
    visual,
    audio: { ...firstAudio!, fakeProbability, segments },
    notice: null,
  };
}
