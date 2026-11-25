import type { Artifact, AudioAIResult, Region, VisualAIResult } from "./analysis-types";

const MODEL = process.env["AI_MODEL"] || "gpt-4o-mini";

class AIServiceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "AIServiceError";
  }
}

const VISUAL_PROMPT = `You are a forensic media analyst specialised in detecting deepfakes, face swaps, GAN/diffusion-generated images and digital manipulation.
Inspect the supplied image(s) carefully: facial boundaries and blending seams, skin texture, eyes/teeth/ears symmetry, hair edges, lighting and shadow consistency, reflections, background warping, text/hands anomalies, compression mismatches, and (for multiple frames) temporal consistency.
Be calibrated: ordinary authentic photos/videos should get LOW probabilities (5-25). Only give high values when you see concrete evidence.
Return ONLY a JSON object with this exact shape:
{
  "fake_probability": number 0-100,
  "frame_scores": number[] (one 0-100 score per supplied image, same order),
  "key_frame": integer index of the most suspicious image (0-based),
  "artifacts": [{"name": short label, "severity": 0-100}] (3-6 items covering: face blending, texture, lighting, eye/teeth detail, background/edges, temporal consistency),
  "regions": [{"x":0-1,"y":0-1,"w":0-1,"h":0-1,"label":string,"score":0-100}] (bounding boxes of suspicious areas on the key frame, relative to width/height; faces if present; empty if nothing suspicious),
  "summary": 2-3 plain-English sentences explaining the finding
}`;

const AUDIO_PROMPT = `You are a forensic audio analyst specialised in detecting synthetic speech, voice cloning and audio deepfakes.
Listen for: robotic or overly smooth prosody, unnatural breathing or no breaths, metallic/vocoder artefacts, abrupt spectral cut-offs, inconsistent room acoustics, spliced segments, unnatural pauses, and mismatched background noise.
Be calibrated: ordinary human recordings should get LOW probabilities (5-25). Only give high values when you hear concrete evidence.
If the clip has no human speech (pure tones, music only, noise or silence), say so plainly in the summary and never invent words.
Return ONLY a JSON object with this exact shape:
{
  "fake_probability": number 0-100,
  "artifacts": [{"name": short label, "severity": 0-100}] (3-6 items covering: prosody, breathing, vocoder artefacts, spectral consistency, background/room tone, splicing),
  "summary": 2-3 plain-English sentences explaining the finding
}`;

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, n));
}

function parseJson(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI reply was not JSON");
  return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
}

function parseArtifacts(v: unknown): Artifact[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((a) => {
      const o = (a ?? {}) as Record<string, unknown>;
      return { name: String(o["name"] ?? "").slice(0, 60), severity: num(o["severity"]) };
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
        w: unit(o["w"]),
        h: unit(o["h"]),
        label: String(o["label"] ?? "Suspicious area").slice(0, 40),
        score: num(o["score"], 50),
      };
    })
    .filter((r) => r.w > 0.01 && r.h > 0.01)
    .slice(0, 6);
}

async function ask(content: unknown[], system: string, model = MODEL): Promise<Record<string, unknown>> {
  const apiKey = process.env["AI_API_KEY"];
  if (!apiKey) throw new Error("AI_API_KEY is not configured");
  const baseUrl = (process.env["AI_BASE_URL"] || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { role: "user", content: content as any },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new AIServiceError(`AI service returned HTTP ${res.status}`, res.status);
  const payload = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
  const reply = payload.choices?.[0]?.message?.content;
  if (typeof reply !== "string") throw new Error("Empty AI reply");
  return parseJson(reply);
}

export async function detectVisual(frames: string[], kind: "image" | "video"): Promise<VisualAIResult> {
  const intro =
    kind === "video"
      ? `These are ${frames.length} frames sampled evenly from one video, in time order.`
      : "This is a single still image.";
  const content = [
    { type: "text", text: `${intro} Analyse for deepfake manipulation.` },
    ...frames.map((url) => ({ type: "image_url", image_url: { url } })),
  ];
  const j = await ask(content, VISUAL_PROMPT);
  const frameScores = Array.isArray(j["frame_scores"])
    ? (j["frame_scores"] as unknown[]).map((s) => num(s))
    : [];
  const keyFrame = Math.min(frames.length - 1, Math.max(0, Math.round(Number(j["key_frame"]) || 0)));
  return {
    fakeProbability: num(j["fake_probability"]),
    frameScores,
    keyFrame,
    artifacts: parseArtifacts(j["artifacts"]),
    regions: parseRegions(j["regions"]),
    summary: String(j["summary"] ?? "").slice(0, 600),
  };
}

export async function detectAudio(wavBase64: string): Promise<AudioAIResult> {
  const content = [
    { type: "text", text: "Analyse this audio clip for synthetic or cloned speech." },
    { type: "input_audio", input_audio: { data: wavBase64, format: "wav" } },
  ];
  const j = await ask(content, AUDIO_PROMPT, process.env["AI_AUDIO_MODEL"] || "gpt-4o-audio-preview");
  return {
    fakeProbability: num(j["fake_probability"]),
    artifacts: parseArtifacts(j["artifacts"]),
    summary: String(j["summary"] ?? "").slice(0, 600),
    transcriptSnippet: "",
  };
}

export function friendlyAIError(err: unknown): string {
  if (err instanceof AIServiceError && err.status === 429)
    return "AI review is busy right now. Showing on-device checks only — try again in a minute.";
  if (err instanceof AIServiceError && (err.status === 401 || err.status === 403))
    return "AI service authentication failed. Check the server AI_API_KEY configuration.";
  if (err instanceof AIServiceError && err.status === 402)
    return "AI review is unavailable because the AI service account has insufficient credits.";
  console.error("AI analysis error", err);
  return "AI review could not finish. Showing on-device checks only.";
}
