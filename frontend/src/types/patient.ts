/** 환자/검사 도메인 타입 (신장내과). */

export type Sex = "M" | "F";

/** 단일 검사 항목 결과 + 정상범위/이상여부. */
export interface LabValue {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly unit: string;
  readonly refLow: number | null;
  readonly refHigh: number | null;
  /** 정상범위 기준 상태 — 셀 색상에 사용. */
  readonly flag: "normal" | "high" | "low";
}

/** 추이 차트 한 점 — 날짜별 주요 검사값. */
export interface LabTrendPoint {
  readonly date: string; // YYYY-MM-DD
  readonly creatinine: number;
  readonly egfr: number;
  readonly bun: number;
}

export interface Patient {
  readonly id: string;
  readonly mrn: string; // 환자번호
  readonly name: string;
  readonly sex: Sex;
  readonly age: number;
  readonly diagnosis: string;
  readonly admittedAt: string;
  readonly attending: string; // 담당의
  readonly room: string;
  readonly labs: readonly LabValue[];
  readonly trend: readonly LabTrendPoint[];
}

/** SOAP 형식 AI 진료 초안. */
export interface SoapDraft {
  readonly subjective: string;
  readonly objective: string;
  readonly assessment: string;
  readonly plan: string;
}
