import type { AnalysisResult, Verdict } from "./analysis-types";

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

/** The winning class probability; never mix independent model scores. */
export function winningProbability(fake: number): number {
  return verdictFor(fake) === "fake" ? fake : realScore(fake);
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
  real: "REAL",
  suspicious: "Suspicious — needs review",
  fake: "FAKE",
};

/** Overall video decision only; no averaging or invented combined probability. */
export function audiovisualVerdict(result: Pick<AnalysisResult, "file" | "visual" | "audio">): { verdict: Verdict; subtitle: string } | null {
  if (result.file.kind !== "video" || !result.visual || !result.audio) return null;
  const v = result.visual.fake;
  const a = result.audio.fake;
  if (![v, a].every(score => Number.isFinite(score) && score >= 0 && score <= 100)) {
    return { verdict: "suspicious", subtitle: "Inconclusive — invalid model evidence" };
  }
  const visualFake = verdictFor(v) === "fake";
  const audioFake = verdictFor(a) === "fake";
  if (visualFake && audioFake) return { verdict: "fake", subtitle: "Suspected audiovisual fake" };
  if (visualFake) return { verdict: "fake", subtitle: "Suspected visual fake" };
  if (audioFake) return { verdict: "fake", subtitle: "Suspected audio fake" };
  return { verdict: "real", subtitle: "Likely authentic" };
}
