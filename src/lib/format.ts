import type { Verdict } from "./analysis-types";
import { verdictFor } from "./scoring";

export type Tone = "real" | "warn" | "fake";

export function toneFor(fake: number): Tone {
  const v: Verdict = verdictFor(fake);
  return v === "real" ? "real" : v === "suspicious" ? "warn" : "fake";
}

export const TONE_TEXT: Record<Tone, string> = { real: "text-real", warn: "text-warn", fake: "text-fake" };
export const TONE_BG: Record<Tone, string> = { real: "bg-real", warn: "bg-warn", fake: "bg-fake" };
export const TONE_SOFT: Record<Tone, string> = {
  real: "bg-real/10 border-real/40",
  warn: "bg-warn/10 border-warn/40",
  fake: "bg-fake/10 border-fake/40",
};
export const TONE_VAR: Record<Tone, string> = { real: "var(--real)", warn: "var(--warn)", fake: "var(--fake)" };

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtDuration(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return m ? `${m}m ${sec}s` : `${sec}s`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
