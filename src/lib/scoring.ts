import type { Verdict } from "./analysis-types";

/** Fake-probability cut-offs (0-100). Below `suspicious` reads as real, at/above `fake` as fake. */
export const THRESHOLDS = { suspicious: 35, fake: 65 } as const;

/** How much the AI reviewer counts versus on-device signal checks. */
export const WEIGHTS = {
  visualAi: 0.7,
  audioAi: 0.65,
  combinedVisual: 0.6,
  strongSignal: 80,
} as const;

export function clamp(n: number, lo = 0, hi = 1): number {
  if (Number.isNaN(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function verdictFor(fake: number): Verdict {
  if (fake >= THRESHOLDS.fake) return "fake";
  if (fake >= THRESHOLDS.suspicious) return "suspicious";
  return "real";
}

export function realScore(fake: number): number {
  return Math.round(100 - clamp(fake, 0, 100));
}

/** On-device checks may lower the AI's estimate by at most this share (they miss many AI-made faces/voices). */
export const MAX_LOCAL_DISCOUNT = 0.1;

/**
 * Blend the AI estimate with the on-device estimate. On-device checks can raise
 * suspicion freely but can only pull the AI score down by 10%. Without AI, the
 * on-device score stands alone.
 */
export function blendScore(ai: number | null, local: number, aiWeight: number): number {
  if (ai === null) return Math.round(clamp(local, 0, 100));
  const weighted = ai * aiWeight + local * (1 - aiWeight);
  return Math.round(clamp(Math.max(weighted, ai * (1 - MAX_LOCAL_DISCOUNT)), 0, 100));
}

/**
 * Combine video and audio into one "both" score. Weighted 60/40, but one strongly
 * fake track (>= 80) is enough to keep the combined score high.
 */
export function combineModalities(visual: number | null, audio: number | null): number {
  if (visual === null && audio === null) return 0;
  if (visual === null) return Math.round(audio as number);
  if (audio === null) return Math.round(visual);
  const weighted = visual * WEIGHTS.combinedVisual + audio * (1 - WEIGHTS.combinedVisual);
  const max = Math.max(visual, audio);
  const result = max >= WEIGHTS.strongSignal ? Math.max(weighted, max * 0.9) : weighted;
  return Math.round(clamp(result, 0, 100));
}

/** 0 at a coin-flip (50), 100 at a certain answer (0 or 100). */
export function confidenceFor(fake: number): number {
  return Math.round(Math.abs(clamp(fake, 0, 100) - 50) * 2);
}

/** How closely two detectors agree, 0-100. */
export function agreementFor(a: number, b: number): number {
  return Math.round(100 - Math.abs(a - b));
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  real: "Likely authentic",
  suspicious: "Suspicious — needs review",
  fake: "Likely deepfake",
};
