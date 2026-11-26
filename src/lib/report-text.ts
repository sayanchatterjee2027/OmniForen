import type { AnalysisResult } from "./analysis-types";
import { fmtBytes, fmtDate } from "./format";
import { VERDICT_LABEL, realScore, percent } from "./scoring";

/** Plain-text incident summary a person can paste into a cybercrime complaint. */
export function buildIncidentSummary(r: AnalysisResult): string {
  const lines = [
    `Suspected deepfake — DeepSentry case ${r.caseId}`,
    `Analysed on: ${fmtDate(r.createdAt)}`,
    `File: ${r.file.name} (${r.file.type}, ${fmtBytes(r.file.size)})`,
    `SHA-256 fingerprint: ${r.file.sha256}`,
    "",
    `Verdict: ${VERDICT_LABEL[r.verdict]} — fake ${percent(r.combined)}%, real ${percent(realScore(r.combined))}%, decision margin ${r.confidence}%`,
  ];
  if (r.visual) lines.push(`${r.file.kind === "image" ? "Image" : "Video"} fake score: ${percent(r.visual.fake)}%`);
  if (r.audio) lines.push(`Audio fake score: ${percent(r.audio.fake)}%`);
  if (r.visual && r.audio) lines.push(`Combined (video + audio) fake score: ${percent(r.combined)}%`);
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
