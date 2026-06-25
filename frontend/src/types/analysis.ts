export interface SlideAnalysis {
  slide_id: string;
  attn_top: [number, number, number][];
}

export interface StructuralAnalysisData {
  stain: "he" | "mt";
  n_slides: number;
  slides: SlideAnalysis[];
}

export interface UmapPoint {
  slide_id: string;
  x: number;
  y: number;
  label?: number;
}

export interface PerClassMetric {
  precision: number;
  recall:    number;
  f1:        number;
  support:   number;
}

export interface AnalysisData {
  bacc:         number;
  class_names:  string[];
  class_abbr:   string[];
  per_class:    Record<string, PerClassMetric>;
  confusion:    number[][];
}

export interface StainPerf {
  mean: number;
  std:  number;
}

export interface PerformanceData {
  he: { dino: StainPerf; phikon: StainPerf; n_slides: number };
  mt: { dino: StainPerf; phikon: StainPerf; n_slides: number };
}
