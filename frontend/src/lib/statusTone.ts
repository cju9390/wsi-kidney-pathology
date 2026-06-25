import type { BadgeProps } from "@/components/ui/badge";
import type { Acuity, ApprovalStatus, ConsultStatus, ConsultUrgency, BedState } from "@/types";

type Tone = NonNullable<BadgeProps["tone"]>;

/** 도메인 상태값 → 배지 색상(tone) 매핑. 화면 전반에서 일관된 색상 규칙을 보장한다. */

export const consultStatusTone: Record<ConsultStatus, Tone> = {
  requested: "warning",
  in_progress: "info",
  read: "primary",
  replied: "success",
};

export const urgencyTone: Record<ConsultUrgency, Tone> = {
  routine: "neutral",
  urgent: "high",
  emergency: "danger",
};

export const acuityTone: Record<Acuity, Tone> = {
  critical: "danger",
  urgent: "high",
  stable: "success",
};

export const approvalTone: Record<ApprovalStatus, Tone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

export const bedStateTone: Record<BedState, Tone> = {
  available: "success",
  occupied: "warning", // 사용중 = 노랑
  cleaning: "neutral",
  reserved: "neutral",
};
