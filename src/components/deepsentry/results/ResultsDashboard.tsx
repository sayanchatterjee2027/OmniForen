import { Info, Printer, RotateCcw } from "lucide-react";
import { useState } from "react";
import { MultimodalTimeline } from "./MultimodalTimeline";
import type { AnalysisResult } from "@/lib/analysis-types";
import { Button } from "@/components/ui/button";
import { fmtBytes, fmtDate } from "@/lib/format";
import { printReport } from "@/lib/print";
import { Logo } from "../SiteHeader";
import { AudioPanel } from "./AudioPanel";
import { ArtifactRadar, DetectorBreakdown, FrameTimeline, AuthenticityDonut, RealFakeByTrack } from "./Charts";
import { CybercrimeDialog } from "./CybercrimeDialog";
import { HeatmapViewer } from "./HeatmapViewer";
import { MetricsGrid } from "./MetricsGrid";
import { ScoreCards } from "./ScoreCards";
import { VerdictBanner } from "./VerdictBanner";

export function ResultsDashboard({ result, onReset }: { result: AnalysisResult; onReset: () => void }) {
  const [selectedFrame, setSelectedFrame] = useState(0);
  return (
    <div className="space-y-6">
      {/* Printed report header */}
      <div className="print-only border-b border-border pb-4">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="font-mono text-xs">Deepfake Analysis Report</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-1 font-mono text-[11px]">
          <span>Case: {result.caseId}</span>
          <span>Date: {fmtDate(result.createdAt)}</span>
          <span>File: {result.file.name}</span>
          <span>Size: {fmtBytes(result.file.size)}</span>
          <span className="col-span-2 break-all">SHA-256: {result.file.sha256}</span>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Report · {result.caseId}</p>
          <h2 className="mt-1 truncate text-2xl font-bold">{result.file.name}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="panel" size="lg" onClick={onReset}>
            <RotateCcw /> New scan
          </Button>
          <Button variant="hero" size="lg" onClick={printReport}>
            <Printer /> Print report
          </Button>
          <CybercrimeDialog result={result} />
        </div>
      </div>

      {result.aiNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-warn" />
          <span>{result.aiNotice}</span>
        </div>
      )}

      {result.compatibilityDecoded && <div className="flex items-start gap-2 rounded-lg border border-border bg-secondary/60 p-3 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>Experimental original-resolution server inference: face detection, frame selection and model scoring use the original video. Only report frames are downscaled. Pixel diagnostics are supporting indicators; the original file fingerprint is preserved.</span>
      </div>}
      <VerdictBanner result={result} />
      <ScoreCards result={result} />
      {result.file.kind === "video" && result.visual && result.audio && <MultimodalTimeline result={result} selected={selectedFrame} onSelect={setSelectedFrame} />}
      {result.visual && <HeatmapViewer visual={result.visual} selected={selectedFrame} onSelect={setSelectedFrame} />}
      <MetricsGrid result={result} />

      <div className="grid gap-4 md:grid-cols-2">
        {result.file.kind === "video" && result.visual && <FrameTimeline result={result} />}
        <RealFakeByTrack result={result} />
        <AuthenticityDonut result={result} />
        <DetectorBreakdown result={result} />
        <ArtifactRadar result={result} />
      </div>

      {result.audio && <AudioPanel audio={result.audio} />}

      <p className="text-xs leading-relaxed text-muted-foreground">
        DeepSentry reports the trained visual and audio model probabilities independently. On-device compression, noise and voice checks are supporting indicators only. Scores are
        probabilistic indicators, not legal proof — keep the original file and this report as evidence.
      </p>
    </div>
  );
}
