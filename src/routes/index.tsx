import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { analyzeWithAI, decodeVideoOnServer } from "@/lib/analyze.functions";
import { trackVisit, trackActivity, scanActivity, failedScan } from "@/lib/activity";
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
        content: "Independent real vs fake scores for video and audio, with heatmaps, metrics and a printable evidence report.",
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

function Index() {
  const [state, setState] = useState<State>({ status: "idle" });
  const ai = useServerFn(analyzeWithAI);
  const decodeVideo = useServerFn(decodeVideoOnServer);
  const previewRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    trackVisit();
    const report = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link && /(^|\.)cybercrime\.gov\.in$/i.test(new URL(link.href, location.href).hostname)) trackActivity({event:"report_click"});
    };
    document.addEventListener("click", report);
    return () => document.removeEventListener("click", report);
  }, []);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  useLayoutEffect(() => {
    if (state.status === "done") {
      resultRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }, [state.status]);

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
    const started = performance.now();
    try {
      const result = await runAnalysis(
        file,
        (data) => ai({ data }),
        (stage) => setState((s) => (s.status === "analyzing" ? { ...s, stage } : s)),
        (data) => decodeVideo({ data }),
      );
      setState({ status: "done", result });
      trackActivity(scanActivity(result));
    } catch (e) {
      console.error(e);
      failedScan(kind, performance.now() - started);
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
            <svg
              aria-hidden="true"
              viewBox="0 0 160 180"
              className="pointer-events-none absolute -right-10 top-1/2 hidden h-[30rem] w-[30rem] -translate-y-1/2 text-slate-950 opacity-[0.065] dark:text-slate-100 sm:block"
            >
              <polygon points="80,10 146,48 146,126 80,164 14,126 14,48" fill="none" stroke="currentColor" strokeWidth="3" />
              <polygon points="80,24 134,55 134,119 80,150 26,119 26,55" fill="none" stroke="#00c9b7" strokeWidth="2" strokeDasharray="5 5" />
              <path d="M80 51 L51 67 L51 99 L80 115 L109 99 L109 67 Z M80 51 V115 M51 67 L80 83 L109 67 M51 99 L80 83 L109 99" fill="none" stroke="#00c9b7" strokeWidth="2" />
              <path d="M80 51 L109 67 L109 99 L80 115" fill="none" stroke="#f59e0b" strokeWidth="2" />
              <path d="M51 67 L80 83 L109 67" fill="none" stroke="#38bdf8" strokeWidth="2" />
              <path d="M67 83 L78 94 L101 70" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="80" cy="51" r="3.5" fill="#38bdf8" />
              <circle cx="51" cy="67" r="3.5" fill="#10b981" />
              <circle cx="109" cy="67" r="3.5" fill="#f59e0b" />
              <circle cx="51" cy="99" r="3.5" fill="#10b981" />
              <circle cx="80" cy="115" r="3.5" fill="#10b981" />
              <circle cx="109" cy="99" r="3.5" fill="#f59e0b" />
            </svg>
            <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-24">
              <div>
                <h1 className="flex w-full max-w-md items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-xl shadow-slate-900/10 dark:border-slate-800/80 dark:bg-[#0b101a] sm:gap-5 sm:px-5">
                  <span className="sr-only">Deepfake detection lab</span>
                  <svg viewBox="0 0 160 180" aria-hidden="true" className="h-[76px] w-[68px] shrink-0 translate-x-0 text-slate-900 dark:text-slate-300 sm:h-[100px] sm:w-[90px]">
                    <polygon points="80,10 146,48 146,126 80,164 14,126 14,48" fill="none" stroke="currentColor" strokeWidth="3" />
                    <polygon points="80,24 134,55 134,119 80,150 26,119 26,55" fill="none" stroke="#00c9b7" strokeWidth="2" strokeDasharray="5 5" />
                    <path d="M80 51 L51 67 L51 99 L80 115 L109 99 L109 67 Z M80 51 V115 M51 67 L80 83 L109 67 M51 99 L80 83 L109 99" fill="none" stroke="#00c9b7" strokeWidth="2" />
                    <path d="M80 51 L109 67 L109 99 L80 115" fill="none" stroke="#f59e0b" strokeWidth="2" />
                    <path d="M51 67 L80 83 L109 67" fill="none" stroke="#38bdf8" strokeWidth="2" />
                    <path d="M67 83 L78 94 L101 70" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="80" cy="51" r="3.5" fill="#38bdf8" />
                    <circle cx="51" cy="67" r="3.5" fill="#10b981" />
                    <circle cx="109" cy="67" r="3.5" fill="#f59e0b" />
                    <circle cx="51" cy="99" r="3.5" fill="#10b981" />
                    <circle cx="80" cy="115" r="3.5" fill="#10b981" />
                    <circle cx="109" cy="99" r="3.5" fill="#f59e0b" />
                  </svg>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block whitespace-nowrap text-[clamp(1.25rem,3.6vw,2rem)] font-medium tracking-[0.17em] text-slate-900 dark:text-slate-100">
                      DEEPFAKE
                    </span>
                    <span className="mt-1 block whitespace-nowrap text-[clamp(0.85rem,2.6vw,1.25rem)] tracking-[0.28em] text-teal-600 dark:text-teal-400">
                      DETECTION LAB
                    </span>
                    <span className="mt-3 flex items-center">
                      <span className="relative h-px flex-1 overflow-hidden bg-slate-300 dark:bg-slate-700">
                        <span
                          aria-hidden="true"
                          className="logo-line-sweep absolute inset-y-0 w-[30%] bg-gradient-to-r from-transparent via-emerald-400 to-transparent"
                        />
                      </span>
                    </span>
                  </span>
                </h1>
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
          <section ref={resultRef} className="mx-auto max-w-7xl scroll-mt-24 px-4 py-10 sm:px-6">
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
