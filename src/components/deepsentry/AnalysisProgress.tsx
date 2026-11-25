import { Check, Loader2 } from "lucide-react";
import { STAGE_LABEL, type Stage } from "@/lib/forensics/pipeline";
import type { MediaKind } from "@/lib/analysis-types";
import { cn } from "@/lib/utils";

const ORDER: Record<MediaKind, Stage[]> = {
  image: ["reading", "forensics", "ai", "scoring"],
  video: ["reading", "frames", "forensics", "audio", "ai", "scoring"],
  audio: ["reading", "audio", "ai", "scoring"],
};

export function AnalysisProgress({
  kind,
  stage,
  fileName,
  previewUrl,
}: {
  kind: MediaKind;
  stage: Stage;
  fileName: string;
  previewUrl: string | null;
}) {
  const steps = ORDER[kind];
  const current = steps.indexOf(stage);
  return (
    <div className="panel grid gap-8 p-6 sm:p-8 md:grid-cols-[1fr_1.1fr]">
      <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-muted">
        {previewUrl && kind === "image" && (
          <img src={previewUrl} alt="File being analysed" className="h-full w-full object-contain" />
        )}
        {previewUrl && kind === "video" && (
          <video src={previewUrl} muted autoPlay loop playsInline className="h-full w-full object-contain" />
        )}
        {kind === "audio" && (
          <div className="flex h-full items-center justify-center gap-1 px-8">
            {Array.from({ length: 40 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 rounded-full bg-primary/70 animate-pulse"
                style={{ height: `${20 + ((i * 37) % 60)}%`, animationDelay: `${(i % 10) * 0.1}s` }}
              />
            ))}
          </div>
        )}
        <div className="bg-grid absolute inset-0" />
        <div className="bg-scan animate-scan absolute inset-x-0 top-0 h-1/4" />
      </div>
      <div>
        <p className="eyebrow">Scanning</p>
        <h2 className="mt-2 truncate text-2xl font-semibold" title={fileName}>{fileName}</h2>
        <ol className="mt-6 space-y-3">
          {steps.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li
                key={s}
                className={cn(
                  "flex items-center gap-3 rounded-md border px-3 py-2.5 text-sm transition-colors",
                  active ? "border-primary/50 bg-primary/10 text-foreground" : "border-border text-muted-foreground",
                  done && "text-foreground",
                )}
              >
                <span className="grid size-6 place-items-center rounded-full border border-current/30">
                  {done ? (
                    <Check className="size-3.5 text-real" />
                  ) : active ? (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  ) : (
                    <span className="font-mono text-[10px]">{i + 1}</span>
                  )}
                </span>
                {STAGE_LABEL[s]}
              </li>
            );
          })}
        </ol>
        <p className="mt-5 text-xs text-muted-foreground">Usually takes 10–40 seconds.</p>
      </div>
    </div>
  );
}
