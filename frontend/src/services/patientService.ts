import type { Patient, SoapDraft } from "@/types";
import { mockPatients } from "@/mock/patients";
import { delay } from "./http";

/**
 * 환자 서비스 (Facade). 환자 목록·상세 + AI 진료 초안(SOAP) Mock 생성.
 * AI 초안은 현재 규칙 기반 더미 — 실제 모델 연동 시 generateDraft 내부만 교체.
 */
class PatientService {
  async list(): Promise<Patient[]> {
    return delay([...mockPatients]);
  }

  async get(id: string): Promise<Patient | undefined> {
    return delay(mockPatients.find((p) => p.id === id));
  }

  /**
   * AI 진료 초안 생성(Mock). 입력 대화내용 + 환자 검사값으로 SOAP 골격을 구성.
   * 백엔드 연동 포인트: fetch('/api/ai/soap', { patient, conversation }).
   */
  async generateDraft(patient: Patient, conversation: string): Promise<SoapDraft> {
    const cr = patient.labs.find((l) => l.key === "cr")?.value;
    const egfr = patient.labs.find((l) => l.key === "egfr")?.value;
    const draft: SoapDraft = {
      subjective:
        conversation.trim() ||
        `${patient.age}세 ${patient.sex === "M" ? "남성" : "여성"}, ${patient.diagnosis} 경과 관찰 중. 환자 호소 증상 입력 내용을 바탕으로 요약됩니다.`,
      objective: `Creatinine ${cr ?? "-"} mg/dL, eGFR ${egfr ?? "-"} mL/min. 입원 후 신기능 추이는 추이 그래프 참고.`,
      assessment: `${patient.diagnosis}. 신기능 악화 추세로 추가 감별 및 협진 고려.`,
      plan: "수액 및 전해질 교정, 신독성 약물 점검, 필요 시 병리과 협진 의뢰. 추적 검사 예정.",
    };
    return delay(draft, 700);
  }
}

export const patientService = new PatientService();
