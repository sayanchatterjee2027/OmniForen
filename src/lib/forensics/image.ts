import type { Region } from "../analysis-types";
import { clamp } from "../scoring";
import { heatColor } from "./colormap";

export const BLOCK = 16;

export interface ForensicFrame {
  canvas: HTMLCanvasElement;
  cols: number;
  rows: number;
  heat: Float32Array; // 0-1 per block (before AI regions)
  elaCanvas: HTMLCanvasElement;
  elaScore: number; // 0-100
  noiseScore: number; // 0-100
  forensic: number; // 0-100
}

export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This image could not be opened."));
    img.src = url;
  });
}

export function toCanvas(src: CanvasImageSource, w: number, h: number, maxDim = 1024): HTMLCanvasElement {
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function canvasToJpeg(canvas: HTMLCanvasElement, maxDim: number, quality = 0.85): string {
  const c = canvas.width > maxDim || canvas.height > maxDim ? toCanvas(canvas, canvas.width, canvas.height, maxDim) : canvas;
  return c.toDataURL("image/jpeg", quality);
}

async function jpegRoundTrip(canvas: HTMLCanvasElement, quality: number): Promise<ImageData> {
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", quality),
  );
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Error-level analysis + noise residual consistency, summarised per 16px block. */
export async function analyzeCanvas(canvas: HTMLCanvasElement): Promise<ForensicFrame> {
  const { width: W, height: H } = canvas;
  const ctx = canvas.getContext("2d")!;
  const orig = ctx.getImageData(0, 0, W, H).data;
  const re = (await jpegRoundTrip(canvas, 0.9)).data;

  const cols = Math.max(1, Math.ceil(W / BLOCK));
  const rows = Math.max(1, Math.ceil(H / BLOCK));
  const blockEla = new Float32Array(cols * rows);
  const blockNoise = new Float32Array(cols * rows);
  const counts = new Uint32Array(cols * rows);
  const noiseCounts = new Uint32Array(cols * rows);

  // ELA visual
  const elaCanvas = document.createElement("canvas");
  elaCanvas.width = W;
  elaCanvas.height = H;
  const ectx = elaCanvas.getContext("2d")!;
  const elaImg = ectx.createImageData(W, H);
  const ed = elaImg.data;

  const gray = new Float32Array(W * H);
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    gray[i] = 0.299 * orig[p]! + 0.587 * orig[p + 1]! + 0.114 * orig[p + 2]!;
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const p = i * 4;
      const dr = Math.abs(orig[p]! - re[p]!);
      const dg = Math.abs(orig[p + 1]! - re[p + 1]!);
      const db = Math.abs(orig[p + 2]! - re[p + 2]!);
      ed[p] = Math.min(255, dr * 18);
      ed[p + 1] = Math.min(255, dg * 18);
      ed[p + 2] = Math.min(255, db * 18);
      ed[p + 3] = 255;
      const bx = Math.floor(x / BLOCK);
      const by = Math.floor(y / BLOCK);
      if (bx >= cols || by >= rows) continue;
      const b = by * cols + bx;
      counts[b]++;
      blockEla[b] = blockEla[b]! + (dr + dg + db) / 3;
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1) {
        const m =
          (gray[i - 1]! + gray[i + 1]! + gray[i - W]! + gray[i + W]!) / 4;
        noiseCounts[b]++;
        blockNoise[b] = blockNoise[b]! + Math.abs(gray[i]! - m);
      }
    }
  }
  ectx.putImageData(elaImg, 0, 0);

  for (let b = 0; b < blockEla.length; b++) {
    blockEla[b] = blockEla[b]! / Math.max(1, counts[b]!);
    blockNoise[b] = blockNoise[b]! / Math.max(1, noiseCounts[b]!);
  }

  // Compare local recompression residuals relative to texture, rather than
  // treating ordinary edges or overall JPEG quality as evidence of editing.
  const eligible: number[] = [];
  for (let b = 0; b < blockNoise.length; b++) {
    if (counts[b]! >= 64 && noiseCounts[b]! >= 32 && blockNoise[b]! >= 0.75) eligible.push(b);
  }
  const ratioOf = (b: number) => Math.log((blockEla[b]! + 0.3) / (blockNoise[b]! + 0.3));
  const logNoise = (b: number) => Math.log(blockNoise[b]! + 0.5);
  const ratios = eligible.map(ratioOf);
  const noises = eligible.map(logNoise);
  const rMed = median(ratios);
  const nMed = median(noises);
  // Floors prevent tiny variations in nearly uniform images becoming extreme z scores.
  const rMad = Math.max(0.18, median(ratios.map(v => Math.abs(v - rMed))) * 1.4826);
  const nMad = Math.max(0.25, median(noises.map(v => Math.abs(v - nMed))) * 1.4826);
  const heat = new Float32Array(cols * rows);
  const compression: number[] = [];
  const noise: number[] = [];
  if (eligible.length >= 12) {
    for (const b of eligible) {
      const rz = Math.abs(ratioOf(b) - rMed) / rMad;
      const nz = Math.abs(logNoise(b) - nMed) / nMad;
      const e = clamp((rz - 1.25) / 3.75);
      const n = clamp((nz - 1.5) / 4);
      compression.push(e);
      noise.push(n);
      // Keep strong isolated signals visible; these are diagnostic strengths, not probabilities.
      heat[b] = Math.max(e, n);
    }
  }
  const summarize = (values: number[]) => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => b - a);
    const count = Math.max(1, Math.ceil(sorted.length * 0.05));
    const upperMean = sorted.slice(0, count).reduce((a, v) => a + v, 0) / count;
    const mean = sorted.reduce((a, v) => a + v, 0) / sorted.length;
    return Math.round(100 * (0.65 * upperMean + 0.35 * mean));
  };
  const elaScore = summarize(compression);
  const noiseScore = summarize(noise);
  const forensic = Math.round(0.7 * elaScore + 0.3 * noiseScore);

  return { canvas, cols, rows, heat, elaCanvas, elaScore, noiseScore, forensic };
}

function blur(src: Float32Array, cols: number, rows: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
          s += src[yy * cols + xx]!;
          n++;
        }
      }
      out[y * cols + x] = s / n;
    }
  }
  return out;
}

/** Merge pixel-level signals with AI-flagged regions and paint a transparent heat overlay. */
export function renderHeatmap(frame: ForensicFrame, regions: Region[]): string {
  const { cols, rows } = frame;
  let h: Float32Array = Float32Array.from(frame.heat);
  for (const r of regions) {
    const cx = (r.x + r.w / 2) * cols;
    const cy = (r.y + r.h / 2) * rows;
    const sx = Math.max(1, (r.w * cols) / 2);
    const sy = Math.max(1, (r.h * rows) / 2);
    const amp = r.score / 100;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const d = ((x + 0.5 - cx) / sx) ** 2 + ((y + 0.5 - cy) / sy) ** 2;
        const v = amp * Math.exp(-d * 1.2);
        const i = y * cols + x;
        h[i] = Math.max(h[i]!, 0.35 * h[i]! + v);
      }
    }
  }
  const smoothed = blur(h, cols, rows);
  for (let i = 0; i < h.length; i++) h[i] = Math.max(h[i]! * 0.85, smoothed[i]!);
  let max = 0;
  for (const v of h) max = Math.max(max, v);
  const norm = Math.max(max, 0.35);

  const small = document.createElement("canvas");
  small.width = cols;
  small.height = rows;
  const sctx = small.getContext("2d")!;
  const img = sctx.createImageData(cols, rows);
  for (let i = 0; i < h.length; i++) {
    const v = h[i]! / norm;
    const [r, g, b] = heatColor(v);
    const p = i * 4;
    img.data[p] = r;
    img.data[p + 1] = g;
    img.data[p + 2] = b;
    img.data[p + 3] = Math.round(255 * 0.85 * v);
  }
  sctx.putImageData(img, 0, 0);

  const out = document.createElement("canvas");
  out.width = frame.canvas.width;
  out.height = frame.canvas.height;
  const octx = out.getContext("2d")!;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(small, 0, 0, cols * BLOCK, rows * BLOCK);
  return out.toDataURL("image/png");
}

/** Mean absolute change of block heat between two frames, 0-1. */
export function heatDifference(a: ForensicFrame, b: ForensicFrame): number {
  if (a.heat.length !== b.heat.length) return 0;
  let s = 0;
  for (let i = 0; i < a.heat.length; i++) s += Math.abs(a.heat[i]! - b.heat[i]!);
  return s / Math.max(1, a.heat.length);
}
