import type { AudioFeatures } from "../analysis-types";
import { clamp } from "../scoring";
import { spectroColor } from "./colormap";

export const ANALYSIS_RATE = 32000;
export const AI_RATE = 16000;
export const MAX_ANALYSIS_SECONDS = 30;
export const MAX_AI_SECONDS = 20;

export async function decodeAudio(file: File): Promise<AudioBuffer | null> {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const buf = await file.arrayBuffer();
    return await ctx.decodeAudioData(buf);
  } catch {
    return null;
  } finally {
    void ctx.close();
  }
}

export async function resample(buffer: AudioBuffer, rate: number, maxSeconds: number): Promise<Float32Array> {
  const seconds = Math.min(buffer.duration, maxSeconds);
  const length = Math.max(1, Math.floor(seconds * rate));
  const off = new OfflineAudioContext(1, length, rate);
  const src = off.createBufferSource();
  src.buffer = buffer;
  src.connect(off.destination);
  src.start(0);
  const rendered = await off.startRendering();
  return rendered.getChannelData(0).slice();
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

function std(values: number[]): number {
  if (values.length < 2) return 0;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - m) ** 2, 0) / values.length);
}

export interface SignalAnalysis {
  features: AudioFeatures;
  acoustic: number;
  spectrogram: string;
  waveform: number[];
  flatnessSeries: { t: number; v: number }[];
  pitchSeries: { t: number; hz: number }[];
}

/** Acoustic signal checks on a mono signal at ANALYSIS_RATE. */
export function analyzeSignal(samples: Float32Array, sourceRate: number): SignalAnalysis {
  const sr = ANALYSIS_RATE;
  const N = 1024;
  const hop = 1024;
  const frames = Math.max(1, Math.floor((samples.length - N) / hop));
  const bins = N / 2;
  const window = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const hfBin = Math.floor((7000 / (sr / 2)) * bins);

  const spec: Float32Array[] = [];
  const flatness: number[] = [];
  const voicedFlatness: number[] = [];
  const rmsList: number[] = [];
  let hfEnergy = 0;
  let totalEnergy = 0;
  const re = new Float64Array(N);
  const im = new Float64Array(N);

  for (let f = 0; f < frames; f++) {
    const off = f * hop;
    let rms = 0;
    for (let i = 0; i < N; i++) {
      const s = samples[off + i] ?? 0;
      rms += s * s;
      re[i] = s * window[i]!;
      im[i] = 0;
    }
    rms = Math.sqrt(rms / N);
    rmsList.push(rms);
    fft(re, im);
    const mag = new Float32Array(bins);
    let logSum = 0;
    let linSum = 0;
    for (let k = 1; k < bins; k++) {
      const p = re[k]! * re[k]! + im[k]! * im[k]! + 1e-12;
      mag[k] = p;
      logSum += Math.log(p);
      linSum += p;
      if (rms > 0.01) {
        totalEnergy += p;
        if (k >= hfBin) hfEnergy += p;
      }
    }
    const fl = Math.exp(logSum / (bins - 1)) / (linSum / (bins - 1));
    flatness.push(fl);
    if (rms > 0.01) voicedFlatness.push(fl);
    spec.push(mag);
  }

  // Pitch track on a 16 kHz decimated copy (autocorrelation).
  const dec = new Float32Array(Math.floor(samples.length / 2));
  for (let i = 0; i < dec.length; i++) dec[i] = (samples[2 * i]! + samples[2 * i + 1]!) / 2;
  const pr = 16000;
  const PN = 1024;
  const minLag = Math.floor(pr / 400);
  const maxLag = Math.floor(pr / 70);
  const pitches: number[] = [];
  const pitchSeries: { t: number; hz: number }[] = [];
  for (let off = 0; off + PN + maxLag < dec.length; off += 512) {
    let energy = 0;
    for (let i = 0; i < PN; i++) energy += dec[off + i]! ** 2;
    if (Math.sqrt(energy / PN) < 0.02) continue;
    let best = 0;
    let bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      let e2 = 0;
      for (let i = 0; i < PN; i++) {
        s += dec[off + i]! * dec[off + i + lag]!;
        e2 += dec[off + i + lag]! ** 2;
      }
      const r = s / Math.sqrt(energy * e2 + 1e-12);
      if (r > best) {
        best = r;
        bestLag = lag;
      }
    }
    if (best > 0.6 && bestLag) {
      const hz = pr / bestLag;
      pitches.push(hz);
      pitchSeries.push({ t: +(off / pr).toFixed(2), hz: Math.round(hz) });
    }
  }

  // Features → suspicion (0-1)
  const pitchMean = pitches.reduce((a, b) => a + b, 0) / Math.max(1, pitches.length);
  const pitchCV = pitches.length >= 10 ? std(pitches) / pitchMean : 0.2;
  const pitchStability = clamp((0.1 - pitchCV) / 0.08);
  const flatStd = voicedFlatness.length >= 10 ? std(voicedFlatness) : 0.1;
  const spectralUniformity = clamp((0.05 - flatStd) / 0.045);
  const hfRatio = hfEnergy / (totalEnergy + 1e-12);
  const bandLimit = sourceRate > 16000 ? clamp((0.002 - hfRatio) / 0.002) * 0.8 : 0.3;
  const quiet = rmsList.filter((r) => r < 0.01);
  const digital = quiet.filter((r) => r < 1e-4).length;
  const digitalSilence = quiet.length >= 5 ? clamp((digital / quiet.length) * 1.5) : 0;

  const acoustic = Math.round(
    100 * (0.35 * pitchStability + 0.25 * spectralUniformity + 0.2 * bandLimit + 0.2 * digitalSilence),
  );

  // Spectrogram image
  const cols = Math.min(spec.length, 900);
  const step = spec.length / cols;
  const rows = 256;
  const c = document.createElement("canvas");
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(cols, rows);
  for (let x = 0; x < cols; x++) {
    const col = spec[Math.floor(x * step)]!;
    for (let y = 0; y < rows; y++) {
      const k = Math.floor((y / rows) * bins);
      const db = 10 * Math.log10(col[k]! + 1e-12);
      const v = clamp((db + 60) / 80);
      const [r, g, b] = spectroColor(v);
      const p = ((rows - 1 - y) * cols + x) * 4;
      img.data[p] = r;
      img.data[p + 1] = g;
      img.data[p + 2] = b;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Waveform peaks
  const peaks = 240;
  const per = Math.max(1, Math.floor(samples.length / peaks));
  const waveform: number[] = [];
  for (let i = 0; i < peaks; i++) {
    let m = 0;
    for (let j = i * per; j < Math.min(samples.length, (i + 1) * per); j++) m = Math.max(m, Math.abs(samples[j]!));
    waveform.push(+m.toFixed(3));
  }

  const seriesStep = Math.max(1, Math.floor(flatness.length / 120));
  const flatnessSeries: { t: number; v: number }[] = [];
  for (let i = 0; i < flatness.length; i += seriesStep) {
    flatnessSeries.push({ t: +((i * hop) / sr).toFixed(2), v: +flatness[i]!.toFixed(3) });
  }

  return {
    features: {
      pitchStability: Math.round(pitchStability * 100),
      spectralUniformity: Math.round(spectralUniformity * 100),
      bandLimit: Math.round(bandLimit * 100),
      digitalSilence: Math.round(digitalSilence * 100),
    },
    acoustic,
    spectrogram: c.toDataURL("image/png"),
    waveform,
    flatnessSeries,
    pitchSeries: pitchSeries.filter((_, i) => i % Math.max(1, Math.floor(pitchSeries.length / 150)) === 0),
  };
}

export function encodeWavBase64(samples: Float32Array, rate: number): string {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
