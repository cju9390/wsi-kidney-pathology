/** 병리 분석/보고서 도메인 타입 (병리과). */

/** 지원 염색. */
export type Stain = "PAS" | "Silver" | "TRI" | "MT" | "HE";

export const STAIN_LABEL: Record<Stain, string> = {
  PAS: "PAS",
  Silver: "Silver Stain",
  TRI: "Masson Trichrome (MT)",
  MT: "Masson Trichrome (MT)",
  HE: "H&E",
};

/** WSI 위에 토글 가능한 검출 구조 레이어. */
export interface DetectedLayer {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly count: number | null;
  readonly visible: boolean;
}

/** 정량 분석 지표 한 항목. */
export interface QuantMetric {
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly unit: string;
}

/** 병리 보고서. */
export interface PathologyReport {
  readonly findings: string;
  readonly diagnosis: string;
  readonly status: "draft" | "final";
  readonly updatedAt: string | null;
}

/** 협진 건에 연결된 병리 분석 결과 묶음. */
export interface AttnOverlay {
  readonly cx: number;
  readonly cy: number;
  readonly r:  number;
  readonly weight: number;
  readonly contrib?: Record<string, number>; // 지표별 기여도 (0~1, 정규화)
}

export interface PathologyResult {
  readonly consultId: string;
  readonly stain: Stain;
  readonly imageUrl: string | null;
  readonly layers: readonly DetectedLayer[];
  readonly metrics: readonly QuantMetric[];
  readonly report: PathologyReport;
  readonly attnOverlays?: readonly AttnOverlay[];
  readonly nPatches?: number;
}
