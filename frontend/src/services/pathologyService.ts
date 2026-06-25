import type { PathologyResult, Stain } from "@/types";
import { mockPathologyResults } from "@/mock/pathology";
import { delay } from "./http";

export const API_BASE = `http://${window.location.hostname}:8001`;

export interface SlideInfo {
  slide_id: string;
  stain:    "HE" | "MT";
  has_svs:  boolean;
}

export interface SlideListResponse {
  stain:  string;
  slides: SlideInfo[];
  total:  number;
}

export interface ApiMetric {
  key:   string;
  label: string;
  value: number;
  unit:  string;
  raw:   number;
}

export interface ApiResult {
  stain:       string;
  slide_id:    string;
  model_label: string;
  metrics:     ApiMetric[];
  layers:      {key:string; label:string; color:string; count:number|null; visible:boolean}[];
  report:      {findings:string; diagnosis:string; status:string; updatedAt:string|null};
  heatmap:     {patch_idx:number; weight:number}[];
  n_patches:   number;
}

/** API 응답 → PathologyResult (프론트 타입) 변환 */
function adaptResult(api: ApiResult, consultId: string): PathologyResult {
  return {
    consultId,
    stain:    api.stain as Stain,
    imageUrl: null,
    layers:   api.layers.map((l) => ({ ...l, visible: l.visible })),
    metrics:  api.metrics.map((m) => ({
      key:   m.key,
      label: m.label,
      value: m.value,
      unit:  m.unit,
    })),
    report: {
      findings:  api.report.findings,
      diagnosis: api.report.diagnosis,
      status:    api.report.status as "draft" | "final",
      updatedAt: api.report.updatedAt,
    },
    attnOverlays: (api as any).attn_overlays ?? [],
    nPatches:     (api as any).n_patches ?? undefined,
  };
}

class PathologyService {
  // ── Mock 데이터 (협진 목록 초기화용) ─────────────────────────────────────
  async list(): Promise<PathologyResult[]> {
    return delay([...mockPathologyResults]);
  }

  async getByConsult(consultId: string): Promise<PathologyResult | undefined> {
    return delay(mockPathologyResults.find((r) => r.consultId === consultId));
  }

  // ── 실제 API 호출 ──────────────────────────────────────────────────────────

  /** API 헬스체크 */
  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** 슬라이드 목록 조회 */
  async listSlides(stain: "HE" | "MT"): Promise<SlideListResponse> {
    const res = await fetch(`${API_BASE}/slides?stain=${stain}`);
    if (!res.ok) throw new Error(`slides fetch failed: ${res.status}`);
    return res.json();
  }

  /** ABMIL 추론 실행 (캐시 우선) */
  async analyzeSlide(
    slideId: string,
    stain: "HE" | "MT",
    useCache = true,
  ): Promise<PathologyResult> {
    const res = await fetch(`${API_BASE}/analyze`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ slide_id: slideId, stain, use_cache: useCache }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail ?? `analyze failed: ${res.status}`);
    }
    const api: ApiResult = await res.json();
    return adaptResult(api, slideId);
  }

  /** 썸네일 URL (img src에 직접 사용) */
  thumbnailUrl(stain: "HE" | "MT", slideId: string, size = 320): string {
    return `${API_BASE}/thumbnail/${stain}/${slideId}?size=${size}`;
  }

  /** DeepZoom URL (OpenSeadragon tileSources에 사용) */
  dziUrl(stain: "HE" | "MT", slideId: string): string {
    return `${API_BASE}/dzi/${stain}/${slideId}`;
  }
}

export const pathologyService = new PathologyService();
