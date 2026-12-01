import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AudioResult } from "@/lib/analysis-types";
import { TONE_BG, fmtDuration, toneFor } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChartCard } from "./Charts";
import { MAX_ANALYSIS_SECONDS } from "@/lib/forensics/audio";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 },
} as const;

export function audioTimeTicks(duration: number): { position: number; label: string }[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const end = Math.min(duration, MAX_ANALYSIS_SECONDS);
  // Prefer round 1/2/5 intervals rather than dividing the clip into fractions.
  const target = end >= 1 ? Math.max(1, end / 6) : end / 6;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(n => n * magnitude).find(n => n >= target)!;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  const count = Math.floor(end / step + 1e-9);
  return Array.from({ length: count + 1 }, (_, i) => {
    const time = Number((i * step).toFixed(Math.min(100, decimals)));
    return {
      position: Math.min(100, (time / end) * 100),
      label: `${time}s`,
    };
  });
}

function AudioTimeAxis({ duration, label }: { duration: number; label: string }) {
  const ticks = audioTimeTicks(duration);
  if (!ticks.length) return null;
  return (
    <div aria-label={label} role="group" className="relative mt-2 h-6 border-t border-border font-mono text-[10px] tabular-nums text-muted-foreground">
      {ticks.map((tick, i) => (
        <div key={i} className="absolute top-0" style={{ left: `${tick.position}%` }}>
          <span aria-hidden="true" className="absolute left-0 top-0 h-1.5 border-l border-border" />
          <span className={cn("absolute top-2 whitespace-nowrap", i === 0 ? "left-0" : tick.position >= 90 ? "right-0" : "left-0 -translate-x-1/2")}>
            {tick.label}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AudioPanel({ audio }: { audio: AudioResult }) {
  const features = [
    { label: "Monotone pitch", value: audio.features.pitchStability, hint: "Real voices wander in pitch" },
    { label: "Uniform spectrum", value: audio.features.spectralUniformity, hint: "Synthetic voices are overly even" },
    { label: "Band-limit cut-off", value: audio.features.bandLimit, hint: "Voice generators often cut high tones" },
    { label: "Digital silence", value: audio.features.digitalSilence, hint: "Real rooms always have some noise" },
  ];
  return (
    <section className="space-y-4">
      <div className="panel print-avoid-break p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Voice analysis</p>
            <h3 className="mt-1 text-xl font-semibold">Waveform & spectrogram</h3>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {fmtDuration(audio.duration)} · {(audio.sampleRate / 1000).toFixed(1)} kHz
          </p>
        </div>
        <div className="mt-5 flex h-20 items-center gap-px">
          {audio.waveform.map((p, i) => (
            <span key={i} className="flex-1 rounded-full bg-primary/70" style={{ height: `${Math.max(3, p * 100)}%` }} />
          ))}
        </div>
        <AudioTimeAxis duration={audio.duration} label="Waveform time in seconds" />
        <div className="mt-4 overflow-hidden rounded-lg border border-border">
          <img src={audio.spectrogram} alt="Audio spectrogram" className="h-40 w-full object-fill [image-rendering:pixelated]" />
        </div>
        <AudioTimeAxis duration={audio.duration} label="Spectrogram time in seconds" />
        <div className="mt-1 flex flex-wrap justify-between gap-x-3 font-mono text-[10px] text-muted-foreground">
          <span>0 Hz (bottom) → 16 kHz (top)</span>
          <span>Time (s) →</span>
        </div>
        {audio.duration > MAX_ANALYSIS_SECONDS && (
          <p className="mt-1 text-[11px] text-muted-foreground">Waveform and spectrogram show the first {MAX_ANALYSIS_SECONDS} seconds.</p>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {features.map((f) => (
            <div key={f.label}>
              <div className="mb-1 flex justify-between text-xs">
                <span>{f.label}</span>
                <span className="font-mono text-muted-foreground">{f.value}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", TONE_BG[toneFor(f.value)])} style={{ width: `${Math.max(2, f.value)}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{f.hint}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard eyebrow="Prosody" title="Pitch over time (Hz)">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={audio.pitchSeries}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="t" unit="s" {...axis} />
              <YAxis {...axis} width={36} domain={["auto", "auto"]} />
              <Tooltip {...tooltipStyle} />
              <Line type="monotone" dataKey="hz" stroke="var(--chart-2)" dot={false} strokeWidth={1.8} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard eyebrow="Spectrum" title="Spectral flatness over time">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={audio.flatnessSeries}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="t" unit="s" {...axis} />
              <YAxis {...axis} width={36} domain={[0, 1]} />
              <Tooltip {...tooltipStyle} />
              <Line type="monotone" dataKey="v" stroke="var(--chart-1)" dot={false} strokeWidth={1.8} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </section>
  );
}
