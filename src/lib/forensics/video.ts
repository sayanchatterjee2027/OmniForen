import { toCanvas } from "./image";
import type { AIResponse } from "../analysis-types";

export interface ExtractedFrames {
  frames: { t: number; canvas: HTMLCanvasElement }[];
  duration: number;
  width: number;
  height: number;
  compatibility?: boolean;
  audioFile?: File | null;
  audioSampleRate?: number | null;
  audioDuration?: number | null;
  originalPrediction?: AIResponse;
}

export interface CompatibilityVideo {
  frames: { t: number; image: string }[];
  duration: number;
  width: number;
  height: number;
  audioPreview: string | null;
  audioSampleRate: number | null;
  audioDuration: number | null;
  prediction: AIResponse;
}

export type CompatibilityDecoder = (data: { video: string }) => Promise<CompatibilityVideo>;
export const MAX_COMPATIBILITY_BYTES = 2 * 1024 * 1024;

function waitForVideo(el: HTMLVideoElement, event: string, ready: () => boolean, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      el.removeEventListener(event, check);
      el.removeEventListener("error", fail);
    };
    const check = () => { if (ready()) { cleanup(); resolve(); } };
    const fail = () => { cleanup(); reject(new Error("Browser could not decode this video or codec.")); };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Browser video decoding timed out."));
    }, ms);
    el.addEventListener(event, check);
    el.addEventListener("error", fail);
    if (el.error) fail(); else check();
  });
}

async function extractNative(file: File, count: number, maxDim: number): Promise<ExtractedFrames> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = waitForVideo(video, "loadeddata", () => video.readyState >= 2, 60000);
    video.src = url;
    video.load();
    await loaded;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Video duration unavailable.");
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error("This video has no readable picture.");
    const frames: ExtractedFrames["frames"] = [];
    for (let i = 0; i < count; i++) {
      const t = Math.max(0, Math.min(duration - 0.05, (duration * (i + 0.5)) / count));
      if (Math.abs(video.currentTime - t) > 0.0001) {
        video.currentTime = t;
        await waitForVideo(video, "seeked", () => !video.seeking && video.readyState >= 2, 15000);
      }
      frames.push({ t, canvas: toCanvas(video, width, height, maxDim) });
    }
    return { frames, duration, width, height };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function base64File(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]!);
    reader.onerror = () => reject(new Error("Could not read original video."));
    reader.readAsDataURL(file);
  });
}

async function frameCanvas(image: string, maxDim: number): Promise<HTMLCanvasElement> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Compatibility frame could not be read."));
    img.src = image;
  });
  return toCanvas(img, img.naturalWidth, img.naturalHeight, maxDim);
}

export async function extractFrames(file: File, count = 8, maxDim = 768, fallback?: CompatibilityDecoder): Promise<ExtractedFrames> {
  try {
    return await extractNative(file, count, maxDim);
  } catch (error) {
    if (!fallback || count !== 30) throw error;
    if (file.size > MAX_COMPATIBILITY_BYTES) {
      throw new Error("This browser cannot decode the video. Compatibility fallback supports files up to 2 MiB; convert to H.264 MP4 for larger files.");
    }
    if (!window.confirm("Your browser cannot decode this video. Allow DeepSentry to send the original video to its server temporarily for compatibility decoding?")) {
      throw new Error("Compatibility upload declined. Try a browser-compatible H.264 MP4.");
    }
    const result = await fallback({ video: await base64File(file) });
    if (result.frames.length !== count) throw new Error("Incomplete compatibility frame set.");
    const frames: ExtractedFrames["frames"] = [];
    for (const frame of result.frames) frames.push({ t: frame.t, canvas: await frameCanvas(frame.image, maxDim) });
    const audioFile = result.audioPreview === null ? null : new File([Uint8Array.from(atob(result.audioPreview), c => c.charCodeAt(0))], "decoded.wav", { type: "audio/wav" });
    return { frames, duration: result.duration, width: result.width, height: result.height,
      compatibility: true, audioFile, audioSampleRate: result.audioSampleRate, audioDuration: result.audioDuration, originalPrediction: result.prediction };
  }
}
