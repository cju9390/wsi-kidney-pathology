import type { NotificationInput } from "@/types";

/**
 * 초기 알림 시드(부서별 히스토리). 드로어가 비어 보이지 않도록 과거 알림 몇 건을 미리 읽음 상태로 적재.
 * INFO(토스트)는 휘발성이라 시드에서 제외된다(store.seed 가 필터). 라이브 예시는 notificationService 가 발행.
 */
export const seedNotifications: NotificationInput[] = [
  // 응급의학과
  { severity: "WARNING", department: "emergency", title: "정기 점검 예정", message: "6월 16일 02:00~04:00 시스템 점검이 예정되어 있습니다.", read: true },
  // 신장내과
  { severity: "ACTION_REQUIRED", department: "nephrology", title: "협진 회신 확인", message: "정환자(AKI-100231) 병리 협진 회신이 등록되었습니다.", read: true, link: "/nephrology?patient=AKI-100231" },
  // 병리과
  { severity: "ACTION_REQUIRED", department: "pathology", title: "신규 협진 요청", message: "오신우(AKI-100258) 협진 요청이 대기 중입니다.", read: true, link: "/pathology?consult=c-002" },
  // 관리자
  { severity: "ACTION_REQUIRED", department: "admin", title: "새 가입 요청", message: "박세포(신장내과) 외 1건의 계정 승인 요청이 있습니다.", read: false, link: "/admin" },
];
