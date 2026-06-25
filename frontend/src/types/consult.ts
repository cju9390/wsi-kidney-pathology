/** 협진 도메인 타입 (신장내과 ↔ 병리과). */

export type ConsultStatus = "requested" | "in_progress" | "read" | "replied";

export const CONSULT_STATUS_LABEL: Record<ConsultStatus, string> = {
  requested: "대기중",
  in_progress: "진행중",
  read: "판독완료",
  replied: "회신완료",
};

export type ConsultUrgency = "routine" | "urgent" | "emergency";

export const URGENCY_LABEL: Record<ConsultUrgency, string> = {
  routine: "일반",
  urgent: "긴급",
  emergency: "응급",
};

/** 협진 타임라인 단계 한 항목. */
export interface ConsultEvent {
  readonly id: string;
  readonly stage: "requested" | "received" | "analyzing" | "read" | "replied";
  readonly label: string;
  readonly at: string;
  readonly actor: string;
}

/** 병리과 회신. */
export interface ConsultReply {
  readonly findings: string;
  readonly diagnosis: string;
  readonly recommendation: string;
  readonly author: string;
  readonly repliedAt: string;
}

export interface Consult {
  readonly id: string;
  readonly patientMrn: string;
  readonly patientName: string;
  readonly diagnosis: string;
  readonly keyLabs: string; // 주요 검사 요약
  readonly reason: string; // 협진 요청 사유
  readonly urgency: ConsultUrgency;
  readonly status: ConsultStatus;
  readonly requestedBy: string;
  readonly requestedAt: string;
  readonly timeline: readonly ConsultEvent[];
  readonly reply: ConsultReply | null;
}
