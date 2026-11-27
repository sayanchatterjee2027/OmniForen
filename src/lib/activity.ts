import type { AnalysisResult, MediaKind } from "./analysis-types";
import { audiovisualVerdict, verdictFor } from "./scoring";
type Source = "direct" | "search" | "social" | "internal" | "other";
export type ScanActivity = {
  event: "scan"; media: MediaKind; verdict: string; manipulation: string; agreement: string; processing_ms: number;
};
type Activity = { event: "page_view"; source: Source; sessionStart: boolean } | { event: "print_request" | "report_click" } | ScanActivity;
function source(): Source {
  if (!document.referrer) return "direct";
  try {
    const ref = new URL(document.referrer);
    if (ref.origin === location.origin) return "internal";
    if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/i.test(ref.hostname)) return "search";
    if (/(^|\.)(facebook\.com|instagram\.com|x\.com|twitter\.com|linkedin\.com|reddit\.com|youtube\.com)$/i.test(ref.hostname)) return "social";
  } catch { /* no raw referrer is sent */ }
  return "other";
}
export function trackActivity(event: Activity) {
  if (typeof window === "undefined" || navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  void fetch("/api/activity", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event), keepalive: true, credentials: "same-origin",
  }).catch(() => {});
}
export function trackVisit() {
  let sessionStart = false;
  try {
    sessionStart = !sessionStorage.getItem("deepsentry-session");
    sessionStorage.setItem("deepsentry-session", "1");
  } catch { /* session count may be incomplete */ }
  trackActivity({event:"page_view", source:source(), sessionStart});
}
const bounded = (ms: number) => Math.max(0,Math.min(600000,Math.round(ms)));
export function scanActivity(result: AnalysisResult): ScanActivity {
  const decision = audiovisualVerdict(result);
  const v = result.visual?.fake;
  const a = result.audio?.fake;
  const valid = (n: number | undefined) => n === undefined || (Number.isFinite(n) && n >= 0 && n <= 100);
  const base = {event:"scan" as const, media:result.file.kind, processing_ms:bounded(result.processingMs)};
  if ((!result.visual && !result.audio) || !valid(v) || !valid(a) || decision?.verdict === "suspicious") return {...base, verdict:"inconclusive", manipulation:"unknown", agreement:"inconclusive"};
  const vf = v !== undefined && verdictFor(v) === "fake";
  const af = a !== undefined && verdictFor(a) === "fake";
  return {...base,
    verdict: decision?.verdict ?? (vf || af ? "fake" : "real"),
    manipulation: decision ? vf && af ? "audiovisual" : vf ? "visual" : af ? "audio" : "authentic" : v !== undefined ? "visual_only" : "audio_only",
    agreement: decision ? vf === af ? "agreement" : "disagreement" : "not_applicable",
  };
}
export function failedScan(kind: MediaKind, elapsed: number) {
  trackActivity({event:"scan", media:kind, verdict:"failed", manipulation:"unknown", agreement:"not_applicable", processing_ms:bounded(elapsed)});
}
