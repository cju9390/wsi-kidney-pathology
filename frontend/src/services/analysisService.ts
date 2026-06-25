const API = `http://${window.location.hostname}:8001`;

export interface TargetStat {
  key:   string;
  label: string;
  unit:  string;
  mae:   number;
  r:     number;
  n:     number;
}

export interface ScatterPoint {
  pred:   number;
  actual: number;
}

export interface ModelAnalysisResult {
  stain:    string;
  n_slides: number;
  stats:    TargetStat[];
  scatter:  Record<string, ScatterPoint[]>;
}

export async function fetchModelAnalysis(stain: 'he' | 'mt'): Promise<ModelAnalysisResult> {
  const res = await fetch(`${API}/model/analysis/${stain}`);
  if (!res.ok) throw new Error(`분석 데이터 없음 (${stain})`);
  return res.json();
}
