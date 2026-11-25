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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalysisResult } from "@/lib/analysis-types";
import { TONE_VAR, toneFor } from "@/lib/format";
import { THRESHOLDS, realScore } from "@/lib/scoring";
import { buildScoreCards } from "./ScoreCards";
import type { ReactNode } from "react";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 12,
    color: "var(--popover-foreground)",
  },
  itemStyle: { color: "var(--popover-foreground)" },
  labelStyle: { color: "var(--muted-foreground)" },
  cursor: { fill: "var(--muted)", opacity: 0.4 },
} as const;

export function ChartCard({ title, eyebrow, children, className }: { title: string; eyebrow: string; children: ReactNode; className?: string }) {
  return (
    <div className={`panel print-avoid-break p-5 ${className ?? ""}`}>
      <p className="eyebrow">{eyebrow}</p>
      <h4 className="mt-1 font-display text-base font-semibold">{title}</h4>
      <div className="mt-4 h-64">{children}</div>
    </div>
  );
}

export function RealFakeByTrack({ result }: { result: AnalysisResult }) {
  const data = buildScoreCards(result)
    .filter((c) => c.fake !== null)
    .map((c) => ({ name: c.title.replace(" (video + audio)", ""), Real: realScore(c.fake!), Fake: c.fake! }));
  return (
    <ChartCard eyebrow="Score comparison" title="Real vs fake by track">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis type="number" domain={[0, 100]} unit="%" {...axis} />
          <YAxis type="category" dataKey="name" width={70} {...axis} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Real" stackId="a" fill="var(--real)" radius={[4, 0, 0, 4]} isAnimationActive={false} />
          <Bar dataKey="Fake" stackId="a" fill="var(--fake)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function OverallDonut({ result }: { result: AnalysisResult }) {
  const data = [
    { name: "Real", value: realScore(result.combined), color: "var(--real)" },
    { name: "Fake", value: result.combined, color: "var(--fake)" },
  ];
  return (
    <ChartCard eyebrow="Overall" title="Authenticity split">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="none" isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip {...tooltipStyle} formatter={(v) => `${v}%`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function DetectorBreakdown({ result }: { result: AnalysisResult }) {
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
    <ChartCard eyebrow="Detectors" title="Signal breakdown (fake %)">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ right: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="name" {...axis} interval={0} angle={-25} textAnchor="end" height={50} />
          <YAxis domain={[0, 100]} {...axis} width={30} />
          <Tooltip {...tooltipStyle} formatter={(val) => `${val}%`} />
          <ReferenceLine y={THRESHOLDS.fake} stroke="var(--fake)" strokeDasharray="4 4" />
          <Bar dataKey="score" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.name} fill={TONE_VAR[toneFor(r.score)]} />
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
    <ChartCard eyebrow="Timeline" title="Fake score frame by frame" className="md:col-span-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ right: 16 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" {...axis} />
          <YAxis domain={[0, 100]} {...axis} width={30} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={THRESHOLDS.fake} stroke="var(--fake)" strokeDasharray="4 4" label={{ value: "fake", fill: "var(--fake)", fontSize: 10, position: "insideTopRight" }} />
          <ReferenceLine y={THRESHOLDS.suspicious} stroke="var(--warn)" strokeDasharray="4 4" label={{ value: "suspicious", fill: "var(--warn)", fontSize: 10, position: "insideTopRight" }} />
          <Line type="monotone" dataKey="fake" name="Blended" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
          <Line type="monotone" dataKey="ai" name="AI reviewer" stroke="var(--chart-4)" strokeWidth={1.5} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="forensic" name="Pixel forensics" stroke="var(--chart-5)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ArtifactRadar({ result }: { result: AnalysisResult }) {
  const data = [
    ...(result.visual?.artifacts ?? []).map((a) => ({ name: a.name, severity: Math.round(a.severity) })),
    ...(result.audio?.artifacts ?? []).map((a) => ({ name: `Voice: ${a.name}`, severity: Math.round(a.severity) })),
  ].slice(0, 10);
  if (data.length < 3) return null;
  return (
    <ChartCard eyebrow="Artifacts" title="Manipulation fingerprint">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="70%">
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar dataKey="severity" stroke="var(--fake)" fill="var(--fake)" fillOpacity={0.3} isAnimationActive={false} />
          <Tooltip {...tooltipStyle} />
        </RadarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
