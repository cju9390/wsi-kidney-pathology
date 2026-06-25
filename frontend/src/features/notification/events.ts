import type { NotificationInput } from "@/types";
import { EventBus } from "@/lib/eventBus";

/**
 * 도메인 이벤트 정의 (Observer 의 발행 메시지).
 * 협진 요청·병리 결과 등록·AKI 위험도 변경 등 "무슨 일이 일어났는가"만 표현한다.
 * 알림 생성 방법(severity/채널)은 모르며, 아래 eventToNotification 규칙표가 변환을 책임진다.
 */
export type DomainEvent =
  // 응급의학과
  | { type: "patient.registered"; patientName: string }
  | { type: "soap.generated"; patientName: string }
  | { type: "icu.bedShortage"; remaining: number }
  | { type: "aki.highRisk"; patientName: string }
  | { type: "aki.emergencyConsult"; patientName: string; bedLabel: string; report: string }
  // 신장내과
  | { type: "pathology.resultArrived"; patientName: string; mrn: string }
  | { type: "consult.arrivedNeph"; patientName: string }
  | { type: "aki.stage3"; patientName: string }
  // 병리과
  | { type: "pathology.readSaved"; patientName: string }
  | { type: "consult.requested"; patientName: string; mrn: string; urgency: string }
  | { type: "consult.urgentRead"; patientName: string };

/** 전역 도메인 이벤트 버스. 발행: 도메인 액션 / 구독: notificationStore.startObserver. */
export const eventBus = new EventBus<DomainEvent>();

/**
 * 이벤트 → 알림 변환 규칙표 (Observer 구독자가 사용).
 * 각 이벤트가 어떤 severity·대상 부서·문구의 알림이 되는지 한 곳에서 관리한다.
 * severity 만 정하면 채널(Toast/Banner/Drawer/Modal)은 NotificationFactory 가 결정한다.
 */
export function eventToNotification(e: DomainEvent): NotificationInput {
  switch (e.type) {
    // 응급의학과
    case "patient.registered":
      return { severity: "INFO", department: "emergency", title: "환자 등록 완료", message: `${e.patientName} 환자가 응급실에 등록되었습니다.` };
    case "soap.generated":
      return { severity: "INFO", department: "emergency", title: "SOAP 생성 완료", message: `${e.patientName} 환자의 SOAP 초안이 생성되었습니다.` };
    case "icu.bedShortage": {
      // 잔여 개수로 색조 결정: 0=빨강 / 중간(1~2)=주황 / 많음(3+)=녹색
      const tone = e.remaining === 0 ? "danger" : e.remaining <= 2 ? "warning" : "success";
      const note = e.remaining === 0 ? "수용 불가 — 즉시 확인하세요." : e.remaining <= 2 ? "여유가 적습니다." : "수용 가능합니다.";
      return {
        severity: "WARNING",
        department: "emergency",
        title: "ICU 병상 현황",
        message: `ICU 잔여 병상이 ${e.remaining}개입니다. ${note}`,
        link: "/emergency",
        tone,
      };
    }
    case "aki.highRisk":
      return { severity: "CRITICAL", department: "emergency", title: "AKI 고위험", message: `${e.patientName} 환자 AKI 고위험 — 응급 투석을 고려하세요.`, link: "/emergency" };
    case "aki.emergencyConsult":
      // 응급의학과 → 신장내과 응급 협진(자동). 신장내과 측 CRITICAL 모달로 리포트 전달.
      return {
        severity: "CRITICAL",
        department: "nephrology",
        title: `응급 협진 요청 · ${e.patientName} (${e.bedLabel})`,
        message: `[응급의학과] ${e.report}`,
        link: "/nephrology",
      };

    // 신장내과
    case "pathology.resultArrived":
      return { severity: "INFO", department: "nephrology", title: "병리 결과 도착", message: `${e.patientName}(${e.mrn}) 병리 결과가 도착했습니다.`, link: "/nephrology" };
    case "consult.arrivedNeph":
      return { severity: "ACTION_REQUIRED", department: "nephrology", title: "협진 요청 도착", message: `${e.patientName} 환자에 대한 협진 요청이 도착했습니다. 확인이 필요합니다.`, link: "/nephrology" };
    case "aki.stage3":
      return { severity: "CRITICAL", department: "nephrology", title: "AKI Stage 3", message: `${e.patientName} 환자 Cr 급상승 — AKI Stage 3, 즉시 평가가 필요합니다.`, link: "/nephrology" };

    // 병리과
    case "pathology.readSaved":
      return { severity: "INFO", department: "pathology", title: "판독 저장 완료", message: `${e.patientName} 판독 결과가 저장되었습니다.` };
    case "consult.requested":
      return { severity: "ACTION_REQUIRED", department: "pathology", title: "신규 협진 요청", message: `${e.patientName}(${e.mrn}) ${e.urgency} 협진 요청이 접수되었습니다.`, link: "/pathology" };
    case "consult.urgentRead":
      return { severity: "CRITICAL", department: "pathology", title: "긴급 판독 요청", message: `${e.patientName} 환자 긴급 판독 요청 — 즉시 확인하세요.`, link: "/pathology" };
  }
}
