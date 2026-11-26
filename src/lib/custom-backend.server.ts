import type { AIResponse, Artifact, AudioAIResult, Region, VisualAIResult } from "./analysis-types";
import { verifiedModelScore } from "./scoring";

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

function parseAudio(root: Record<string, unknown>): AudioAIResult | null {
  if ("audio" in root && !asRecord(root["audio"])) throw new Error("Missing audio model result");
  const o = asRecord(pick(root, "audio", "voice", "speech")) ?? root;
  return {
    fakeProbability: fakeProbability(o),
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
  const final = asRecord(root["final"]);
  const modelFinal = final ? verifiedModelScore(visual?.fakeProbability ?? null, audio?.fakeProbability ?? null, fakeProbability(final)) : undefined;
  return { visual, audio, notice: null, modelFinal };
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
  const reply = parseCustomBackendReply(await res.json(), input);
  if (reply.modelFinal === undefined) throw new Error("Trained backend did not return its final result");
  return reply;
}
