import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalysisResult } from "@/lib/analysis-types";
import { toneFor } from "@/lib/format";
import { realScore } from "@/lib/scoring";
import { buildScoreCards } from "./ScoreCards";
import { useId, useState, type ReactNode } from "react";

const GLASS = { real: "#16C65B", fake: "#EF243B", warn: "#F59E0B" } as const;
function useGlassId() { return useId().replace(/[^a-zA-Z0-9_-]/g, ""); }
function GlassDefs({ id }: { id: string }) {
  return <defs>{([
    ["real", "#42ED88", GLASS.real, "#087B3C"],
    ["fake", "#FF6570", GLASS.fake, "#B00924"],
    ["warn", "#FFD166", GLASS.warn, "#B45309"],
  ] as const).map(([tone, light, mid, dark]) => (
    <linearGradient key={tone} id={`${id}-${tone}`} x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stopColor={light} />
      <stop offset="12%" stopColor={light} stopOpacity={0.85} />
      <stop offset="35%" stopColor={mid} />
      <stop offset="100%" stopColor={dark} stopOpacity={0.96} />
    </linearGradient>
  ))}</defs>;
}
const glassFill = (id: string, tone: string) => `url(#${id}-${tone})`;



const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: {
    background: "color-mix(in srgb, var(--popover) 85%, transparent)",
    backdropFilter: "blur(16px)",
    boxShadow: "0 8px 24px #00000018",
    border: "1px solid var(--border)",
    borderRadius: 14,
    fontSize: 12,
    color: "var(--popover-foreground)",
  },
  itemStyle: { color: "var(--popover-foreground)" },
  labelStyle: { color: "var(--muted-foreground)" },
  cursor: { fill: "var(--muted)", opacity: 0.4 },
} as const;

export function ChartCard({ title, eyebrow, children, className }: { title: string; eyebrow: string; children: ReactNode; className?: string }) {
  return (
    <div className={`panel print-avoid-break min-w-0 p-5 backdrop-blur-xl ${className ?? ""}`}>
      <p className="eyebrow">{eyebrow}</p>
      <h4 className="mt-1 font-display text-base font-semibold">{title}</h4>
      <div className="mt-4 h-64">{children}</div>
    </div>
  );
}

export function RealFakeByTrack({ result }: { result: AnalysisResult }) {
  const id = useGlassId();
  const data = buildScoreCards(result)
    .filter((c) => c.fake !== null)
    .map((c) => ({ name: c.title, Real: realScore(c.fake!), Fake: c.fake! }));
  return (
    <ChartCard eyebrow="Score comparison" title="Real vs fake by track">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <GlassDefs id={id} />
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis type="number" domain={[0, 100]} unit="%" {...axis} />
          <YAxis type="category" dataKey="name" width={70} {...axis} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} payload={[{ value: "Real", type: "square", color: GLASS.real }, { value: "Fake", type: "square", color: GLASS.fake }]} />
          <Bar dataKey="Real" stackId="a" fill={glassFill(id, "real")} stroke="#ffffff40" radius={[10, 0, 0, 10]} isAnimationActive={false} />
          <Bar dataKey="Fake" stackId="a" fill={glassFill(id, "fake")} stroke="#ffffff40" radius={[0, 10, 10, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function AuthenticityDonut({ result }: { result: AnalysisResult }) {
  const id = useGlassId();
  const [selected, setSelected] = useState<"visual" | "audio">("visual");
  const hasBoth = !!result.visual && !!result.audio;
  const track = selected === "audio" ? result.audio ?? result.visual : result.visual ?? result.audio;
  if (!track) return null;
  const fake = track.fake;
  const title = track === result.audio ? "Audio" : result.file.kind === "image" ? "Image" : "Video";
  const data = [
    { name: "Real", value: realScore(fake), color: GLASS.real },
    { name: "Fake", value: fake, color: GLASS.fake },
  ];
  return (
    <ChartCard eyebrow="Model score" title={title + " authenticity split"}>
      {hasBoth && (
        <div className="mb-2 flex justify-center gap-2" aria-label="Choose independent model">
          {(["visual", "audio"] as const).map(key => (
            <button key={key} type="button" aria-pressed={selected === key} onClick={() => setSelected(key)}
              className={`rounded-md border px-3 py-1 text-xs ${selected === key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
              {key === "visual" ? "Video" : "Audio"}
            </button>
          ))}
        </div>
      )}
      <ResponsiveContainer width="100%" height={hasBoth ? "85%" : "100%"}>
        <PieChart>
          <GlassDefs id={id} />
          <Pie data={data} dataKey="value" innerRadius="58%" outerRadius="85%" paddingAngle={2} cornerRadius={5} stroke="#ffffff50" strokeWidth={1} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.name} fill={glassFill(id, d.name === "Real" ? "real" : "fake")} />
            ))}
          </Pie>
          <Tooltip {...tooltipStyle} formatter={(v) => `${v}%`} />
          <Legend wrapperStyle={{ fontSize: 12 }} payload={data.map(d => ({ value: d.name, type: "circle", color: d.color }))} />
        </PieChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function DetectorBreakdown({ result }: { result: AnalysisResult }) {
  const id = useGlassId();
  const v = result.visual;
  const a = result.audio;
  const rows: { name: string; score: number }[] = [];
  if (v) {
    if (v.ai !== null) rows.push({ name: "AI visual", score: v.ai });
    rows.push({ name: "Compression", score: v.ela });
    rows.push({ name: "Noise", score: v.noise });
    if (v.temporal !== null) rows.push({ name: "Flicker", score: v.temporal });
  }
  if (a) {
    if (a.ai !== null) rows.push({ name: "AI voice", score: a.ai });
    rows.push({ name: "Pitch", score: a.features.pitchStability });
    rows.push({ name: "Spectrum", score: a.features.spectralUniformity });
    rows.push({ name: "Band-limit", score: a.features.bandLimit });
    rows.push({ name: "Silence", score: a.features.digitalSilence });
  }
  return (
    <ChartCard eyebrow="Detectors" title="Supporting signal indicators (0–100)">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ right: 8 }}>
          <GlassDefs id={id} />
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="name" {...axis} interval={0} angle={-25} textAnchor="end" height={50} />
          <YAxis domain={[0, 100]} {...axis} width={30} />
          <Tooltip {...tooltipStyle} formatter={(val) => `${val}%`} />
          <Bar dataKey="score" radius={[10, 10, 0, 0]} stroke="#ffffff40" isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.name} fill={glassFill(id, toneFor(r.score))} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function FrameTimeline({ result }: { result: AnalysisResult }) {
  const data = result.visual?.frameScores ?? [];
  return (
    <ChartCard eyebrow="Timeline" title="Frame-level forensic indicators" className="md:col-span-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ right: 16 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" {...axis} />
          <YAxis domain={[0, 100]} {...axis} width={30} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="ai" name="Model frame score (if available)" stroke="var(--chart-4)" strokeWidth={1.5} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="forensic" name="Pixel forensics" stroke="var(--chart-5)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ArtifactRadar({ result }: { result: AnalysisResult }) {
  const id = useGlassId();
  const data = [
    ...(result.visual?.artifacts ?? []).map((a) => ({ name: a.name, severity: Math.round(a.severity) })),
    ...(result.audio?.artifacts ?? []).map((a) => ({ name: `Voice: ${a.name}`, severity: Math.round(a.severity) })),
  ].slice(0, 10);
  if (data.length < 3) return null;
  return (
    <ChartCard eyebrow="Artifacts" title="Manipulation fingerprint">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="70%">
          <GlassDefs id={id} />
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar dataKey="severity" stroke={GLASS.fake} fill={glassFill(id, "fake")} fillOpacity={0.4} isAnimationActive={false} />
          <Tooltip {...tooltipStyle} />
        </RadarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
