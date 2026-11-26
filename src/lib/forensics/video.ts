import { toCanvas } from "./image";

export interface ExtractedFrames {
  frames: { t: number; canvas: HTMLCanvasElement }[];
  duration: number;
  width: number;
  height: number;
}

function once(el: HTMLMediaElement, event: string, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      el.removeEventListener(event, ok);
      reject(new Error(`Timed out waiting for video ${event}`));
    }, ms);
    const ok = () => {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      resolve();
    };
    el.addEventListener(event, ok);
  });
}

export async function extractFrames(file: File, count = 8, maxDim = 768): Promise<ExtractedFrames> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await once(video, "loadeddata", 15000);
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      video.currentTime = 1e9;
      await once(video, "seeked").catch(() => undefined);
      duration = video.duration;
      if (!Number.isFinite(duration)) duration = video.currentTime || 1;
    }
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error("This video has no picture we can read.");
    const frames: ExtractedFrames["frames"] = [];
    for (let i = 0; i < count; i++) {
      const t = Math.min(duration - 0.05, (duration * (i + 0.5)) / count);
      const target = Math.max(0, t);
      if (Math.abs(video.currentTime - target) > 0.0001) {
        const seek = once(video, "seeked");
        video.currentTime = target;
        await seek;
      }
      frames.push({ t: Math.max(0, t), canvas: toCanvas(video, width, height, maxDim) });
    }
    return { frames, duration, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
