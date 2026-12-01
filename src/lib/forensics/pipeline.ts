import type {
  AIResponse,
  AnalysisResult,
  AudioResult,
  FrameScore,
  FrameEvidence,
  HeatmapData,
  MediaKind,
  VisualResult,
} from "../analysis-types";
import {
  AI_RATE,
  ANALYSIS_RATE,
  MAX_ANALYSIS_SECONDS,
  analyzeSignal,
  decodeAudio,
  resample,
} from "./audio";
import {
  BLOCK,
  type ForensicFrame,
  analyzeCanvas,
  canvasToJpeg,
  heatDifference,
  loadImage,
  renderHeatmap,
  toCanvas,
} from "./image";
import { extractFrames, type CompatibilityDecoder } from "./video";
import { activationRegions, renderModelAttribution } from "./attribution";
import { analyzeFullAudio, type AIFn } from "./audio-inference";

export type Stage = "reading" | "frames" | "forensics" | "audio" | "ai" | "scoring";

export const STAGE_LABEL: Record<Stage, string> = {
  reading: "Reading file & fingerprinting",
  frames: "Sampling frames",
  forensics: "Running pixel forensics",
  audio: "Analysing voice & spectrum",
  ai: "Trained deepfake models",
  scoring: "Scoring & building report",
};

export const MAX_FILE_MB = 200;

export function detectKind(file: File): MediaKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp", "bmp", "gif"].includes(ext)) return "image";
  if (["mp4", "mov", "webm", "mkv", "m4v", "avi"].includes(ext)) return "video";
  if (["mp3", "wav", "m4a", "aac", "ogg", "flac", "opus"].includes(ext)) return "audio";
  return null;
}

// Bound the encoded request so 30 sampled frames and the WAV clip fit
// within the server-function transport limit.
function modelFrame(canvas: HTMLCanvasElement): string {
  for (const [dim, quality] of [[512, 0.75], [384, 0.65], [320, 0.6], [256, 0.5]]) {
    const encoded = canvasToJpeg(canvas, dim!, quality!);
    if (encoded.length <= 40_000) return encoded;
  }
  throw new Error("A sampled frame could not be compressed within the model upload limit.");
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export async function runAnalysis(
  file: File,
  ai: AIFn,
  onStage: (s: Stage) => void,
  fallback?: CompatibilityDecoder,
): Promise<AnalysisResult> {
  const started = performance.now();
  const kind = detectKind(file);
  if (!kind) throw new Error("Please upload an image, video or audio file.");
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Files up to ${MAX_FILE_MB} MB are supported.`);

  onStage("reading");
  const hash = await sha256(file);

  let width: number | null = null;
  let height: number | null = null;
  let duration: number | null = null;
  let frames: { t: number; index: number; forensic: ForensicFrame }[] = [];
  let aiFrames: string[] = [];
  let compatibility = false;
  let decodedAudio: File | null = null;
  let decodedAudioRate: number | null = null;
  let originalAudioDuration: number | null = null;
  let originalPrediction: AIResponse | undefined;

  if (kind === "image") {
    const img = await loadImage(file);
    width = img.naturalWidth;
    height = img.naturalHeight;
    const canvas = toCanvas(img, width, height, 1600);
    URL.revokeObjectURL(img.src);
    onStage("forensics");
    frames = [{ t: 0, index: 0, forensic: await analyzeCanvas(canvas) }];
    aiFrames = [canvasToJpeg(canvas, 1024, 0.9)];
  } else if (kind === "video") {
    onStage("frames");
    const ex = await extractFrames(file, 30, 768, fallback);
    compatibility = ex.compatibility === true;
    decodedAudio = ex.audioFile ?? null;
    decodedAudioRate = ex.audioSampleRate ?? null;
    originalAudioDuration = ex.audioDuration ?? null;
    originalPrediction = ex.originalPrediction;
    width = ex.width;
    height = ex.height;
    duration = ex.duration;
    onStage("forensics");
    for (let index = 0; index < ex.frames.length; index++) {
      const f = ex.frames[index]!;
      frames.push({ t: f.t, index, forensic: await analyzeCanvas(f.canvas) });
    }
    if (!originalPrediction) aiFrames = ex.frames.map((f) => modelFrame(f.canvas));
  }

  // Audio track (audio files, and the soundtrack of videos when present)
  let signal: ReturnType<typeof analyzeSignal> | null = null;
  let modelSamples: Float32Array | null = null;
  let sampleRate = 0;
  let audioDuration = 0;
  if (kind === "audio" || kind === "video") {
    onStage("audio");
    const buffer = compatibility ? (decodedAudio ? await decodeAudio(decodedAudio) : null) : await decodeAudio(file);
    if (compatibility && decodedAudio && !buffer) throw new Error("The compatibility audio track could not be decoded; no complete verdict is available.");
    if (buffer && buffer.duration > 0.3) {
      sampleRate = decodedAudioRate ?? buffer.sampleRate;
      audioDuration = originalAudioDuration ?? buffer.duration;
      if (kind === "audio") duration = buffer.duration;
      const analysis = await resample(buffer, ANALYSIS_RATE, MAX_ANALYSIS_SECONDS);
      signal = analyzeSignal(analysis, sampleRate);
      // Resample once to preserve global model-window boundaries and sample continuity.
      if (!originalPrediction) modelSamples = await resample(buffer, AI_RATE, buffer.duration);
    } else if (kind === "audio") {
      throw new Error("This audio file could not be decoded by your browser. Try MP3 or WAV.");
    }
  }

  onStage("ai");
  let aiRes: AIResponse;
  try {
    aiRes = originalPrediction ?? await analyzeFullAudio(kind, aiFrames, modelSamples, ai);
  } catch (e) {
    console.error(e);
    throw new Error("The trained detection backend could not complete this scan. No model verdict is available.");
  }

  if (originalPrediction?.audio && !signal) throw new Error("Original video audio evidence could not be displayed; no complete result.");
  if (aiRes.notice || (kind !== "audio" && !aiRes.visual) || ((kind === "audio" || modelSamples !== null) && !aiRes.audio)) {
    throw new Error(aiRes.notice ?? "Required trained-model prediction is unavailable.");
  }

  onStage("scoring");

  // ---- Visual ----
  let visual: VisualResult | null = null;
  if (frames.length) {
    const v = aiRes.visual;
    // Preserve the original eight-frame cadence for aggregate diagnostics.
    // All 30 samples remain available for individual evidence inspection.
    const summaryFrames = kind === "video" ? Array.from({ length: 8 }, (_, i) => frames[Math.round(i * (frames.length - 1) / 7)]!) : frames;
    let temporal: number | null = null;
    if (kind === "video" && summaryFrames.length > 1) {
      let d = 0;
      for (let i = 1; i < summaryFrames.length; i++) d += heatDifference(summaryFrames[i - 1]!.forensic, summaryFrames[i]!.forensic);
      d /= summaryFrames.length - 1;
      temporal = Math.round(100 * Math.min(1, Math.max(0, (d - 0.06) / 0.2)));
    }
    const frameScores: FrameScore[] = frames.map(f => {
      const aiScore = v ? (v.frameScores[f.index] ?? (kind === "image" ? v.fakeProbability : null)) : null;
      return {
        t: +f.t.toFixed(2),
        label: kind === "video" ? ((duration ?? 0) < 60 ? `${f.t.toFixed(1)}s` : fmtTime(f.t)) : "Image",
        forensic: f.forensic.forensic,
        ai: aiScore,
        fake: aiScore ?? f.forensic.forensic,
      };
    });
    const meanForensic = summaryFrames.reduce((a, f) => a + f.forensic.forensic, 0) / summaryFrames.length;
    const forensic = Math.round(temporal === null ? meanForensic : 0.75 * meanForensic + 0.25 * temporal);
    const key = frames.find(f => f.index === (v?.modelAttribution ? 0 : v?.keyFrame)) ?? frames[0]!;
    function makeEvidence(f: typeof key): FrameEvidence {
      const pixel = f.forensic;
      const pixelMap = Array.from({ length: pixel.rows }, (_, y) => Array.from(pixel.heat.slice(y * pixel.cols, (y + 1) * pixel.cols)));
      const modelEvidence = v?.frameEvidence?.find(entry => entry.index === f.index);
      const attribution = modelEvidence?.attribution ?? (f.index === 0 ? v?.modelAttribution : null);
      const heatmap: HeatmapData = {
        original: pixel.canvas.toDataURL("image/jpeg", 0.9),
        heat: renderHeatmap(pixel, []),
        ela: pixel.elaCanvas.toDataURL("image/jpeg", 0.85),
        width: pixel.canvas.width,
        height: pixel.canvas.height,
        regions: activationRegions(pixelMap, { x: 0, y: 0, w: Math.min(1, pixel.cols * BLOCK / pixel.canvas.width), h: Math.min(1, pixel.rows * BLOCK / pixel.canvas.height) }, 0.6, "Pixel anomaly"),
        modelGradcam: f.index === 0 ? v?.modelGradcam ?? null : null,
        modelHeat: attribution ? renderModelAttribution(attribution, pixel.canvas.width, pixel.canvas.height) : null,
        modelRegions: attribution ? activationRegions(attribution.map, attribution.box, 0.7, "High activation") : [],
        modelHasSignal: attribution?.map.some(row => row.some(value => value > 0)) ?? false,
        frameLabel: kind === "video" ? `Frame at ${f.t.toFixed(2)}s` : null,
      };
      return { t: f.t, index: f.index, heatmap, ela: pixel.elaScore, noise: pixel.noiseScore,
        forensic: pixel.forensic, imageFake: modelEvidence?.fake ?? null };
    }
    const frameEvidence = frames.map(makeEvidence);
    const ela = Math.round(summaryFrames.reduce((a, f) => a + f.forensic.elaScore, 0) / summaryFrames.length);
    const noise = Math.round(summaryFrames.reduce((a, f) => a + f.forensic.noiseScore, 0) / summaryFrames.length);
    const artifacts = v?.artifacts.length
      ? v.artifacts
      : [
          { name: "Compression inconsistency", severity: ela },
          { name: "Noise pattern mismatch", severity: noise },
          ...(temporal !== null ? [{ name: "Frame-to-frame flicker", severity: temporal }] : []),
        ];
    visual = {
      fake: v!.fakeProbability,
      ai: v?.fakeProbability ?? null,
      forensic,
      ela,
      noise,
      temporal,
      frameScores,
      artifacts,
      summary:
        v?.summary ||
        "Trained visual model prediction; browser forensic checks are supporting indicators only.",
      heatmap: frameEvidence.find(f => f.index === key.index)!.heatmap,
      ...(kind === "video" ? { frameEvidence } : {}),
    };
  }

  // ---- Audio ----
  let audio: AudioResult | null = null;
  if (signal) {
    const a = aiRes.audio;
    const f = signal.features;
    audio = {
      fake: a!.fakeProbability,
      ai: a?.fakeProbability ?? null,
      acoustic: signal.acoustic,
      features: f,
      artifacts: a?.artifacts.length
        ? a.artifacts
        : [
            { name: "Monotone pitch", severity: f.pitchStability },
            { name: "Uniform spectrum", severity: f.spectralUniformity },
            { name: "Band-limit cut-off", severity: f.bandLimit },
            { name: "Digital silence", severity: f.digitalSilence },
          ],
      summary:
        a?.summary ||
        "Trained audio model prediction; browser acoustic checks are supporting indicators only.",
      transcriptSnippet: a?.transcriptSnippet ?? "",
      spectrogram: signal.spectrogram,
      waveform: signal.waveform,
      flatnessSeries: signal.flatnessSeries,
      pitchSeries: signal.pitchSeries,
      duration: audioDuration,
      sampleRate,
      segments: a?.segments ?? [],
    };
  }

  const date = new Date();
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  return {
    caseId: `DS-${ymd}-${hash.slice(0, 6).toUpperCase()}`,
    createdAt: date.toISOString(),
    file: { name: file.name, type: file.type || kind, size: file.size, kind, sha256: hash, width, height, duration },
    visual,
    audio,
    processingMs: Math.round(performance.now() - started),
    framesAnalyzed: frames.length,
    modelFramesAnalyzed: originalPrediction ? frames.length : aiFrames.length,
    aiNotice: aiRes.notice,
    ...(compatibility ? { compatibilityDecoded: true } : {}),
  };
}
