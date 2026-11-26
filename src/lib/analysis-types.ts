export type MediaKind = "image" | "video" | "audio";
export type Verdict = "real" | "suspicious" | "fake";

export interface Artifact {
  name: string;
  severity: number; // 0-100
}

export interface Region {
  x: number; // 0-1, relative to image width
  y: number;
  w: number;
  h: number;
  label: string;
  score: number; // 0-100
}

/** What the AI reviewer returns for still images / video frames. */
export interface ModelAttribution {
  map: number[][]; // normalized positive Grad-CAM contributions, not fake probabilities
  box: { x: number; y: number; w: number; h: number }; // normalized first analysed frame crop
}

export interface VisualAIResult {
  fakeProbability: number; // 0-100
  frameScores: number[]; // per submitted frame, 0-100
  artifacts: Artifact[];
  regions: Region[]; // on the key frame (index keyFrame)
  keyFrame: number;
  modelGradcam?: string | null;
  modelAttribution?: ModelAttribution | null;
  summary: string;
}

/** What the AI reviewer returns for audio. */
export interface AudioAIResult {
  fakeProbability: number;
  artifacts: Artifact[];
  summary: string;
  transcriptSnippet: string;
}

export interface AIResponse {
  visual: VisualAIResult | null;
  audio: AudioAIResult | null;
  notice: string | null;
}

export interface FrameScore {
  t: number; // seconds
  label: string;
  fake: number;
  forensic: number;
  ai: number | null;
}

export interface HeatmapData {
  original: string; // data URL
  heat: string; // data URL (transparent overlay)
  ela: string; // data URL
  width: number;
  height: number;
  regions: Region[];
  frameLabel: string | null;
  modelGradcam?: string | null;
  modelHeat?: string | null;
  modelRegions?: Region[];
  modelHasSignal?: boolean;
}

export interface VisualResult {
  fake: number;
  ai: number | null;
  forensic: number;
  ela: number;
  noise: number;
  temporal: number | null;
  frameScores: FrameScore[];
  artifacts: Artifact[];
  summary: string;
  heatmap: HeatmapData;
}

export interface AudioFeatures {
  pitchStability: number; // 0-100 suspicion
  spectralUniformity: number;
  bandLimit: number;
  digitalSilence: number;
}

export interface AudioResult {
  fake: number;
  ai: number | null;
  acoustic: number;
  features: AudioFeatures;
  artifacts: Artifact[];
  summary: string;
  transcriptSnippet: string;
  spectrogram: string; // data URL
  waveform: number[]; // 0-1 peaks
  flatnessSeries: { t: number; v: number }[];
  pitchSeries: { t: number; hz: number }[];
  duration: number;
  sampleRate: number;
}

export interface FileInfo {
  name: string;
  type: string;
  size: number;
  kind: MediaKind;
  sha256: string;
  width: number | null;
  height: number | null;
  duration: number | null;
}

export interface AnalysisResult {
  caseId: string;
  createdAt: string;
  file: FileInfo;
  visual: VisualResult | null;
  audio: AudioResult | null;
  processingMs: number;
  framesAnalyzed: number; // browser forensic frames
  modelFramesAnalyzed?: number; // submitted visual model frames
  aiNotice: string | null;
}
