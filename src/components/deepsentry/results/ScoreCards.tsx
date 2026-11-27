import { AlertTriangle, AudioLines, CheckCircle2, Film, GitCompare, Image as ImageIcon } from "lucide-react";
import type { AnalysisResult } from "@/lib/analysis-types";
import { TONE_SOFT, TONE_TEXT, toneFor } from "@/lib/format";
import { VERDICT_LABEL, audiovisualVerdict, realScore, verdictFor, percent } from "@/lib/scoring";
import { cn } from "@/lib/utils";

interface CardSpec {
  key: string;
  title: string;
  icon: typeof Film;
  fake: number | null;
  ai: number | null;
  local: number | null;
  localLabel: string;
  note?: string;
}

export function buildScoreCards(result: AnalysisResult): CardSpec[] {
  const isImage = result.file.kind === "image";
  const cards: CardSpec[] = [];
  if (result.file.kind !== "audio") {
    cards.push({
      key: "visual",
      title: isImage ? "Image" : "Video",
      icon: isImage ? ImageIcon : Film,
      fake: result.visual?.fake ?? null,
      ai: result.visual?.ai ?? null,
      local: result.visual?.forensic ?? null,
      localLabel: "Pixel forensics (supporting)",
    });
  }
  if (result.file.kind !== "image") {
    cards.push({
      key: "audio",
      title: "Audio",
      icon: AudioLines,
      fake: result.audio?.fake ?? null,
      ai: result.audio?.ai ?? null,
      local: result.audio?.acoustic ?? null,
      localLabel: "Acoustic checks (supporting)",
      ...(result.audio ? {} : { note: "No audio model result available." }),
    });
  }
  return cards;
}

function Bar({ value, className }: { value: number; className: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full", className)} style={{ width: `${value}%` }} />
    </div>
  );
}

function ModalityAgreement({ result }: { result: AnalysisResult }) {
  const decision = audiovisualVerdict(result);
  if (!decision || !result.visual || !result.audio) return null;
  const valid = decision.verdict !== "suspicious";
  const tracks = [
    { name: "Visual verdict", fake: result.visual.fake },
    { name: "Audio verdict", fake: result.audio.fake },
  ];
  const agree = valid && verdictFor(tracks[0].fake) === verdictFor(tracks[1].fake);
  const tone = agree ? (decision.verdict === "fake" ? "fake" : "real") : "warn";
  const Icon = agree ? CheckCircle2 : AlertTriangle;
  const description = !valid
    ? "One or both model scores are invalid. Agreement cannot be assessed."
    : agree
      ? decision.verdict === "fake"
        ? "Both models flag possible manipulation."
        : "Neither model flags manipulation. This is not proof of authenticity."
      : verdictFor(tracks[0].fake) === "fake"
        ? "Possible visual manipulation detected while audio is not flagged."
        : "Possible audio manipulation detected while visuals are not flagged.";
  return (
    <div className="panel print-avoid-break p-5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <GitCompare className="size-4 text-primary" /> Modality Agreement
      </div>
      <div className={cn("mt-5 flex flex-col items-center gap-2 rounded-lg border p-4 text-center", TONE_SOFT[tone])}>
        <Icon className={cn("size-8", TONE_TEXT[tone])} aria-hidden="true" />
        <div className={cn("text-lg font-semibold", TONE_TEXT[tone])}>
          {!valid ? "INCONCLUSIVE" : agree ? "AGREEMENT" : "DISAGREEMENT"}
        </div>
      </div>
      <div className="mt-4 space-y-3 text-sm">
        {tracks.map(track => {
          const usable = Number.isFinite(track.fake) && track.fake >= 0 && track.fake <= 100;
          return (
            <div key={track.name} className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">{track.name}</span>
              <span className={cn("font-mono font-medium", TONE_TEXT[usable ? toneFor(track.fake) : "warn"])}>
                {usable ? VERDICT_LABEL[verdictFor(track.fake)] : "Unavailable"}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-4 border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}

export function ScoreCards({ result }: { result: AnalysisResult }) {
  const cards = buildScoreCards(result);
  return (
    <div className={cn("grid gap-4", result.file.kind === "video" && result.visual && result.audio ? "md:grid-cols-3" : cards.length === 2 ? "md:grid-cols-2" : "")}>
      {cards.map((c) => {
        const Icon = c.icon;
        const tone = c.fake !== null ? toneFor(c.fake) : "real";
        const verdict = c.fake === null ? null : verdictFor(c.fake);
        return (
          <div key={c.key} className="panel print-avoid-break p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Icon className="size-4 text-primary" /> {c.title}
              </div>
              {c.fake !== null && (
                <span className="verdict-glass rounded-full px-3 py-1 font-mono text-xs" data-tone={tone} data-selected="true">{VERDICT_LABEL[verdictFor(c.fake)]}</span>
              )}
            </div>
            {c.fake === null ? (
              <p className="mt-6 text-sm text-muted-foreground">{c.note}</p>
            ) : (
              <>
                <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-3">
                  <div className={cn("min-w-0 rounded-md border border-transparent px-2 py-1", verdict === "real" && "verdict-glass")} data-tone="real" data-selected={verdict === "real"}>
                    <div className="eyebrow">Real{verdict === "real" ? " · Selected" : ""}</div>
                    <div className="whitespace-nowrap font-mono text-xl font-medium leading-tight tracking-tight tabular-nums md:text-base lg:text-xl 2xl:text-2xl text-real">{percent(realScore(c.fake))}%</div>
                  </div>
                  <div className={cn("min-w-0 rounded-md border border-transparent px-2 py-1", verdict === "fake" && "verdict-glass")} data-tone="fake" data-selected={verdict === "fake"}>
                    <div className="eyebrow">Fake{verdict === "fake" ? " · Selected" : ""}</div>
                    <div className="whitespace-nowrap font-mono text-xl font-medium leading-tight tracking-tight tabular-nums md:text-base lg:text-xl 2xl:text-2xl text-fake">{percent(c.fake)}%</div>
                  </div>
                </div>
                <div className="mt-4 flex h-2.5 overflow-hidden rounded-full">
                  <div className="verdict-liquid" data-tone="real" style={{ width: `${realScore(c.fake)}%` }} />
                  <div className="verdict-liquid" data-tone="fake" style={{ width: `${c.fake}%` }} />
                </div>
                <div className="mt-5 space-y-3 text-xs">
                  {c.ai !== null && (
                    <div>
                      <div className="mb-1 flex justify-between text-muted-foreground">
                        <span>Trained model</span>
                        <span className="font-mono tabular-nums">{percent(c.ai)}%</span>
                      </div>
                      <Bar value={c.ai} className="bg-primary" />
                    </div>
                  )}
                  {c.local !== null && (
                    <div>
                      <div className="mb-1 flex justify-between text-muted-foreground">
                        <span>{c.localLabel}</span>
                        <span className="font-mono tabular-nums">{c.local}%</span>
                      </div>
                      <Bar value={c.local} className="bg-chart-5" />
                    </div>
                  )}
                  {c.note && <p className="text-muted-foreground">{c.note}</p>}
                </div>
              </>
            )}
          </div>
        );
      })}
      {result.file.kind === "video" && result.visual && result.audio && (
        <ModalityAgreement result={result} />
      )}
    </div>
  );
}
