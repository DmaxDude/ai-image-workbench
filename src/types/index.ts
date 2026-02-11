export interface DetectionResult {
  class: string;
  score: number;
  bbox: [number, number, number, number];
}

export type QualityCheckId =
  | "blur"
  | "resolution"
  | "text-density"
  | "background-clutter"
  | "centering"
  | "single-object"
  | "ai-origin";

export interface QualityCheckResult {
  id: QualityCheckId;
  label: string;
  passed: boolean;
  score: number;
  value: string;
  reason: string;
  weight: number;
}

export type AiOriginVerdict =
  | "likely-authentic"
  | "inconclusive"
  | "likely-ai-generated";

export type EnabledCheckMap = Record<QualityCheckId, boolean>;

export interface AnalysisPreferences {
  minWidth: number;
  minHeight: number;
  blurPassThreshold: number;
  maxTextAreaPercent: number;
  maxBackgroundClutterPercent: number;
  maxCenterOffsetPercent: number;
  expectedObjectCount: number;
  maxAiGeneratedPercent: number;
  enabledChecks: EnabledCheckMap;
}

export interface AnalysisReport {
  width: number;
  height: number;
  qualityScore: number;
  aiGeneratedLikelihood: number;
  aiOriginVerdict: AiOriginVerdict;
  checks: QualityCheckResult[];
  objects: DetectionResult[];
  extractedText: string;
}

export interface ImageState {
  file: File | null;
  preview: string | null;
}
