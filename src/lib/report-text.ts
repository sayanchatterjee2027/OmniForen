import type { AnalysisResult } from "./analysis-types";
import { fmtBytes, fmtDate } from "./format";
import { VERDICT_LABEL, realScore, percent, verdictFor } from "./scoring";

/** Plain-text incident summary a person can paste into a cybercrime complaint. */
export function buildIncidentSummary(r: AnalysisResult): string {
  const lines = [
    `Suspected deepfake — DeepSentry case ${r.caseId}`,
    `Analysed on: ${fmtDate(r.createdAt)}`,
    `File: ${r.file.name} (${r.file.type}, ${fmtBytes(r.file.size)})`,
    `SHA-256 fingerprint: ${r.file.sha256}`,
    "",
  ];
  for (const track of [
    ...(r.visual ? [{ name: r.file.kind === "image" ? "Image" : "Video", fake: r.visual.fake }] : []),
    ...(r.audio ? [{ name: "Audio", fake: r.audio.fake }] : []),
  ]) {
    lines.push(`${track.name} verdict: ${VERDICT_LABEL[verdictFor(track.fake)]} — fake ${percent(track.fake)}%, real ${percent(realScore(track.fake))}%`);
  }
  if (r.visual && r.audio) lines.push("Visual and audio are independent results; no combined verdict.");
  const artifacts = [...(r.visual?.artifacts ?? []), ...(r.audio?.artifacts ?? [])]
    .filter((a) => a.severity >= 40)
    .map((a) => `${a.name} (${Math.round(a.severity)}%)`);
  if (artifacts.length) lines.push(`Supporting indicators (not used in verdict): ${artifacts.join(", ")}`);
  const summary = [r.visual?.summary, r.audio?.summary].filter(Boolean).join(" ");
  if (summary) lines.push("", `Findings: ${summary}`);
  lines.push(
    "",
    "Where I found this content: [add the link / platform / phone number]",
    "Person(s) shown or impersonated: [add details]",
    "Note: automated analysis — an indicator, not legal proof.",
  );
  return lines.join("\n");
}
