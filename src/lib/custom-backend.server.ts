import type { AIResponse, Artifact, AudioAIResult, AudioSegmentScore, FrameModelEvidence, ModelAttribution, Region, VisualAIResult } from "./analysis-types";

/**
 * Adapter for the team's own detection backend (ResNet-50 + LSTM + AASIST-L).
 * When CUSTOM_BACKEND_URL is set, analyze.functions.ts forwards the downscaled
 * frames and 16 kHz WAV clip here instead of the built-in AI review.
 *
 * The parser is deliberately tolerant: it accepts probabilities as 0-1 or 0-100,
 * common key spellings, and {label, confidence} style replies.
 */

export interface CustomBackendInput {
  kind: "image" | "video" | "audio";
  frames: string[]; // data:image/jpeg;base64,... URLs
  audio: string | null; // base64 WAV, 16 kHz mono
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, n));
}

/** Accept 0-1 or 0-100 probabilities. */
function prob(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return num(n <= 1 ? n * 100 : n);
}

function pick(o: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
}

function fakeProbability(o: Record<string, unknown>): number {
  // FastAPI returns fractional probabilities in the explicit "fake" field.
  if (o["fake"] !== undefined) {
    const n = o["fake"];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1) {
      throw new Error("Invalid trained-model probability");
    }
    return n * 100;
  }
  const direct = pick(o, "fake_probability", "fakeProbability", "fake_score", "score", "probability");
  if (direct !== undefined) return prob(direct);
  const label = String(pick(o, "label", "verdict", "prediction") ?? "").toLowerCase();
  const conf = prob(pick(o, "confidence"), 50);
  if (label.includes("fake") || label.includes("manipulat") || label.includes("synthetic")) return conf;
  if (label.includes("real") || label.includes("authentic") || label.includes("genuine"))
    return 100 - conf;
  throw new Error("Backend reply did not contain a detection probability");
}

function parseArtifacts(v: unknown): Artifact[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((a) => {
      if (typeof a === "string") return { name: a.slice(0, 60), severity: 50 };
      const o = (a ?? {}) as Record<string, unknown>;
      return {
        name: String(pick(o, "name", "label", "type") ?? "").slice(0, 60),
        severity: prob(pick(o, "severity", "score")),
      };
    })
    .filter((a) => a.name)
    .slice(0, 8);
}

function parseRegions(v: unknown): Region[] {
  if (!Array.isArray(v)) return [];
  const unit = (x: unknown) => Math.min(1, Math.max(0, Number(x) || 0));
  return v
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return {
        x: unit(o["x"]),
        y: unit(o["y"]),
        w: unit(pick(o, "w", "width")),
        h: unit(pick(o, "h", "height")),
        label: String(pick(o, "label", "name") ?? "Suspicious area").slice(0, 40),
        score: prob(pick(o, "score", "severity"), 50),
      };
    })
    .filter((r) => r.w > 0.01 && r.h > 0.01)
    .slice(0, 6);
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function parseAttribution(o: Record<string, unknown>): ModelAttribution | null {
  const map = o["gradcam_map"];
  const box = asRecord(o["gradcam_box"]);
  if (!Array.isArray(map) || map.length < 1 || map.length > 64 || !box) return null;
  const cols = Array.isArray(map[0]) ? map[0].length : 0;
  if (!cols || cols > 64 || !map.every(row => Array.isArray(row) && row.length === cols &&
    row.every(v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1))) return null;
  const { x, y, w, h } = box;
  if (typeof x !== "number" || typeof y !== "number" || typeof w !== "number" || typeof h !== "number" ||
    ![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.000001 || y + h > 1.000001) return null;
  return { map: map as number[][], box: { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) } };
}

function strictFraction(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? v * 100 : null;
}

function parseFrameEvidence(raw: unknown, count: number): FrameModelEvidence[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const entries: FrameModelEvidence[] = [];
  for (const value of raw.slice(0, 30)) {
    const o = asRecord(value);
    if (!o) continue;
    const index = o.index;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= count || seen.has(index)) continue;
    seen.add(index);
    entries.push({ index, fake: strictFraction(o.fake), attribution: parseAttribution(o) });
  }
  return entries.sort((a, b) => a.index - b.index);
}

function parseAudioSegments(raw: unknown, maxSeconds = 34.01): AudioSegmentScore[] {
  if (!Array.isArray(raw)) return [];
  const entries: AudioSegmentScore[] = [];
  for (const value of raw.slice(0, 128)) {
    const o = asRecord(value);
    if (!o) continue;
    const { start, end } = o;
    const fake = strictFraction(o.fake);
    if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) ||
      !Number.isFinite(end) || start < 0 || end <= start || end > maxSeconds || fake === null) continue;
    entries.push({ start, end, fake });
  }
  return entries.sort((a, b) => a.start - b.start).filter((entry, i, all) => i === 0 || entry.start >= all[i - 1]!.end);
}

function parseVisual(root: Record<string, unknown>, frameCount: number): VisualAIResult | null {
  if ("visual" in root && !asRecord(root["visual"])) throw new Error("Missing visual model result");
  const o = asRecord(pick(root, "visual", "image", "video", "frames_result")) ?? root;
  const fake = fakeProbability(o);
  const frameScoresRaw = pick(o, "frame_scores", "frameScores", "per_frame");
  const frameScores = Array.isArray(frameScoresRaw)
    ? frameScoresRaw.map((s) => prob(s)).slice(0, frameCount)
    : [];
  const keyFrame = Math.min(
    Math.max(0, Math.round(Number(pick(o, "key_frame", "keyFrame")) || 0)),
    Math.max(0, frameCount - 1),
  );
  return {
    fakeProbability: fake,
    modelAttribution: parseAttribution(o),
    frameEvidence: parseFrameEvidence(o.frame_evidence, frameCount),
    frameScores,
    keyFrame,
    modelGradcam: typeof root["gradcam"] === "string" && root["gradcam"].startsWith("data:image/jpeg;base64,")
      ? root["gradcam"]
      : null,
    artifacts: parseArtifacts(o["artifacts"]),
    regions: parseRegions(pick(o, "regions", "boxes", "bounding_boxes")),
    summary: String(pick(o, "summary", "explanation", "reason") ?? (o["fake"] !== undefined ? "Trained visual classifier score from the supplied face frame(s). Grad-CAM, when available, explains the first face crop; it does not prove manipulation." : "")).slice(0, 600),
  };
}

function parseAudio(root: Record<string, unknown>, maxSeconds?: number): AudioAIResult | null {
  if ("audio" in root && !asRecord(root["audio"])) throw new Error("Missing audio model result");
  const o = asRecord(pick(root, "audio", "voice", "speech")) ?? root;
  return {
    fakeProbability: fakeProbability(o),
    segments: parseAudioSegments(o.segments, maxSeconds),
    artifacts: parseArtifacts(o["artifacts"]),
    summary: String(pick(o, "summary", "explanation", "reason") ?? "").slice(0, 600),
    transcriptSnippet: String(pick(o, "transcript", "transcriptSnippet") ?? "").slice(0, 300),
  };
}

/** Normalise the team's backend reply into DeepSentry's AIResponse shape. */
export function parseCustomBackendReply(body: unknown, input: CustomBackendInput): AIResponse {
  const root = asRecord(body);
  if (!root) throw new Error("Custom backend reply was not a JSON object");
  const visual = input.frames.length ? parseVisual(root, input.frames.length) : null;
  const audio = input.audio ? parseAudio(root) : null;
  return { visual, audio, notice: null };
}

/** POST the scan to the team's backend and normalise its reply. Throws on failure. */
export async function analyzeWithCustomBackend(
  url: string,
  apiKey: string | undefined,
  input: CustomBackendInput,
): Promise<AIResponse> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(300_000),
    redirect: "manual",
  });
  if (!res.ok) throw new Error(`Custom backend replied ${res.status}`);
  return parseCustomBackendReply(await res.json(), input);
}


/** Only original-video inference may return global intervals up to 60s. */
export function parseOriginalVideoReply(body: unknown): AIResponse {
  const root = asRecord(body);
  if (!root) throw new Error("Invalid original-video result");
  const visual = parseVisual(root, 30);
  const audio = root.audio === null ? null : parseAudio(root, 60.01);
  if (!visual || visual.frameEvidence?.length !== 30 || visual.frameEvidence.some(e => e.fake === null || !e.attribution)) {
    throw new Error("Incomplete original-resolution visual evidence");
  }
  if (audio && !audio.segments?.length) throw new Error("Incomplete original-resolution audio evidence");
  return { visual, audio, notice: null };
}
