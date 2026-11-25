import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, AudioLines, Film, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { AnalysisProgress } from "@/components/deepsentry/AnalysisProgress";
import { HowItWorks } from "@/components/deepsentry/HowItWorks";
import { ReportSection } from "@/components/deepsentry/ReportSection";
import { SiteFooter } from "@/components/deepsentry/SiteFooter";
import { SiteHeader } from "@/components/deepsentry/SiteHeader";
import { UploadZone } from "@/components/deepsentry/UploadZone";
import { ResultsDashboard } from "@/components/deepsentry/results/ResultsDashboard";
import { Button } from "@/components/ui/button";
import { analyzeWithAI } from "@/lib/analyze.functions";
import type { AnalysisResult, MediaKind } from "@/lib/analysis-types";
import { type Stage, detectKind, runAnalysis } from "@/lib/forensics/pipeline";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DeepSentry — Deepfake Detector for Video, Audio & Images" },
      {
        name: "description",
        content:
          "Upload a video, voice clip or photo and get real vs fake scores, a manipulation heatmap, printable evidence report and one-click help reporting to cybercrime.gov.in.",
      },
      { property: "og:title", content: "DeepSentry — Deepfake Detector" },
      {
        property: "og:description",
        content: "Real vs fake scores for video, audio and both, with heatmaps, metrics and a printable evidence report.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type State =
  | { status: "idle" }
  | { status: "analyzing"; stage: Stage; kind: MediaKind; fileName: string; preview: string | null }
  | { status: "done"; result: AnalysisResult }
  | { status: "error"; message: string };

function DeepfakeLogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={className} fill="none">
      <path d="M60 7 105 32v55L60 112 15 87V32L60 7Z" stroke="#16B8C4" strokeWidth="5" strokeLinejoin="round" />
      <path d="m15 32 45 26 45-26M60 58v54" stroke="#22D3DE" strokeWidth="4" strokeLinejoin="round" />
      <path d="m60 7 45 25v55L60 112" stroke="#F59E0B" strokeWidth="4" strokeLinejoin="round" opacity=".9" />
      <path d="m38 61 15 15 31-33" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Index() {
  const [state, setState] = useState<State>({ status: "idle" });
  const ai = useServerFn(analyzeWithAI);
  const previewRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const handleFile = async (file: File) => {
    const kind = detectKind(file);
    if (!kind) {
      toast.error("Please upload a video, audio or image file.");
      return;
    }
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const preview = kind === "audio" ? null : URL.createObjectURL(file);
    previewRef.current = preview;
    setState({ status: "analyzing", stage: "reading", kind, fileName: file.name, preview });
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    try {
      const result = await runAnalysis(
        file,
        (data) => ai({ data }),
        (stage) => setState((s) => (s.status === "analyzing" ? { ...s, stage } : s)),
      );
      setState({ status: "done", result });
    } catch (e) {
      console.error(e);
      setState({ status: "error", message: e instanceof Error ? e.message : "Analysis failed." });
    }
  };

  const reset = () => setState({ status: "idle" });

  return (
    <div id="top" className="min-h-screen">
      <SiteHeader />
      <main>
        {state.status !== "done" && (
          <section className="no-print bg-hero relative border-b border-border/60">
            <div className="bg-grid pointer-events-none absolute inset-0" />
            <DeepfakeLogoMark className="pointer-events-none absolute -right-10 top-1/2 h-[28rem] w-[28rem] -translate-y-1/2 text-foreground opacity-[0.045] sm:right-8 lg:right-24" />
            <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-24">
              <div>
                <div className="flex items-center gap-4 sm:gap-5">
                  <DeepfakeLogoMark className="h-20 w-20 shrink-0 text-foreground sm:h-24 sm:w-24" />
                  <h1 className="text-4xl font-extrabold leading-[1.02] tracking-tight sm:text-5xl lg:text-6xl">
                    <span className="block">Deepfake</span>
                    <span className="block text-primary">detection lab</span>
                  </h1>
                </div>
                <p className="mt-6 max-w-lg text-lg text-muted-foreground">
                  Upload a video, voice note or photo. DeepSentry scores how real or fake it is, shows exactly
                  where it was manipulated, and helps you report it to the cybercrime cell.
                </p>
                <div className="mt-8 grid max-w-md grid-cols-3 gap-3">
                  {[
                    { icon: Film, label: "Video" },
                    { icon: AudioLines, label: "Audio" },
                    { icon: ImageIcon, label: "Image" },
                  ].map(({ icon: Icon, label }) => (
                    <div key={label} className="rounded-lg border border-border bg-card/60 p-3">
                      <Icon className="size-5 text-primary" />
                      <div className="mt-2 text-sm font-medium">{label}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">real · fake score</div>
                    </div>
                  ))}
                </div>
              </div>
              <div id="analyze" ref={sectionRef} className="scroll-mt-24">
                {state.status === "analyzing" ? (
                  <AnalysisProgress kind={state.kind} stage={state.stage} fileName={state.fileName} previewUrl={state.preview} />
                ) : (
                  <div className="space-y-4">
                    {state.status === "error" && (
                      <div className="flex items-start gap-3 rounded-lg border border-fake/40 bg-fake/10 p-4 text-sm">
                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-fake" />
                        <div className="flex-1">
                          <p className="font-medium">We couldn't finish that scan</p>
                          <p className="text-muted-foreground">{state.message}</p>
                        </div>
                        <Button variant="ghost" size="sm" onClick={reset}>Dismiss</Button>
                      </div>
                    )}
                    <UploadZone onFile={handleFile} />
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {state.status === "done" && (
          <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
            <ResultsDashboard result={state.result} onReset={reset} />
          </section>
        )}

        <HowItWorks />
        <ReportSection />
      </main>
      <SiteFooter />
    </div>
  );
}
