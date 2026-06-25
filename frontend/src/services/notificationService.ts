import type { Department } from "@/types";
import { eventBus, type DomainEvent } from "@/features/notification/events";

/**
 * 부서별 데모 이벤트(서버 푸시 시뮬레이션).
 * 로그인한 부서가 4개 채널(Toast/Banner/Drawer/Modal)을 모두 체험하도록
 * 대표 이벤트를 시간차로 발행한다. 실제로는 WebSocket/SSE 수신부로 교체할 지점.
 */
const DEMO_EVENTS: Record<Department, DomainEvent[]> = {
  emergency: [
    { type: "patient.registered", patientName: "노발열" }, // INFO → Toast
    { type: "aki.highRisk", patientName: "서호흡" }, // CRITICAL → Modal
    // ICU 잔여 배너는 EmergencyDashboard 가 실제 병상 수로 직접 발행한다(개수별 색상).
  ],
  nephrology: [
    { type: "pathology.resultArrived", patientName: "정환자", mrn: "AKI-100231" }, // INFO → Toast
    { type: "consult.arrivedNeph", patientName: "노발열" }, // ACTION_REQUIRED → Drawer
    { type: "aki.stage3", patientName: "오신우" }, // CRITICAL → Modal
  ],
  pathology: [
    { type: "pathology.readSaved", patientName: "정환자" }, // INFO → Toast
    { type: "consult.requested", patientName: "한복막", mrn: "AKI-100244", urgency: "긴급" }, // ACTION_REQUIRED → Drawer
    { type: "consult.urgentRead", patientName: "노발열" }, // CRITICAL → Modal
  ],
  admin: [],
};

class NotificationService {
  /**
   * 로그인 부서의 데모 이벤트를 staggered 발행한다(2.6s 간격). 해제 함수 반환.
   * 백엔드 연동 시: 이 메서드를 WebSocket 구독으로 교체(eventBus.publish 는 그대로 사용).
   */
  simulate(dept: Department): () => void {
    const events = DEMO_EVENTS[dept] ?? [];
    const timers = events.map((e, i) => setTimeout(() => eventBus.publish(e), 2600 + i * 2800));
    return () => timers.forEach(clearTimeout);
  }
}

export const notificationService = new NotificationService();
