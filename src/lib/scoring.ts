import type { Verdict } from "./analysis-types";

/** Same binary threshold as the original Python backend. */
export const THRESHOLDS = { fake: 50 } as const;

export function clamp(n: number, lo = 0, hi = 1): number {
  if (Number.isNaN(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function verdictFor(fake: number): Verdict {
  if (fake >= THRESHOLDS.fake) return "fake";
  return "real";
}

export function realScore(fake: number): number {
  return 100 - clamp(fake, 0, 100);
}

/** Strict original 60/40 fusion; do not round before making the verdict. */
export function combineModalities(visual: number | null, audio: number | null): number {
  if (visual === null && audio === null) throw new Error("No trained-model result available.");
  if (visual === null) return audio!;
  if (audio === null) return visual;
  return 0.6 * visual + 0.4 * audio;
}

/** Validate the authoritative backend result against the unadjusted model scores. */
export function verifiedModelScore(visual: number | null, audio: number | null, final: number | undefined): number {
  const expected = combineModalities(visual, audio);
  if (final === undefined || !Number.isFinite(final) || final < 0 || final > 100 ||
      Math.abs(expected - final) > 0.0001) {
    throw new Error("Missing or inconsistent trained-model fusion result.");
  }
  return final;
}

/** Display-only rounding, never used for classification. */
export function percent(value: number): string {
  return value.toFixed(2);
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
