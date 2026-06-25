import type { Consult, ConsultReply, ConsultUrgency } from "@/types";
import { mockConsults } from "@/mock/consults";
import { delay } from "./http";

/** 협진 요청 입력. */
export interface ConsultRequestInput {
  patientMrn: string;
  patientName: string;
  diagnosis: string;
  keyLabs: string;
  reason: string;
  urgency: ConsultUrgency;
  requestedBy: string;
}

/** 협진 서비스 (Facade). 신장내과 ↔ 병리과 협진 생성·상태전이·회신. */
class ConsultService {
  async list(): Promise<Consult[]> {
    return delay([...mockConsults]);
  }

  /** 협진 요청 생성. */
  async request(input: ConsultRequestInput): Promise<Consult> {
    const now = new Date().toISOString();
    const consult: Consult = {
      id: `c-${Date.now()}`,
      ...input,
      status: "requested",
      requestedAt: now,
      timeline: [
        { id: `t-${Date.now()}`, stage: "requested", label: "협진 요청", at: now, actor: `${input.requestedBy} (신장내과)` },
      ],
      reply: null,
    };
    return delay(consult);
  }

  /** 병리과 회신 등록 — 상태를 replied 로 전이. */
  async reply(consult: Consult, reply: ConsultReply): Promise<Consult> {
    const updated: Consult = {
      ...consult,
      status: "replied",
      reply,
      timeline: [
        ...consult.timeline,
        { id: `t-${Date.now()}`, stage: "replied", label: "협진 회신", at: reply.repliedAt, actor: `${reply.author} (병리과)` },
      ],
    };
    return delay(updated);
  }
}

export const consultService = new ConsultService();
