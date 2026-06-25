import type { Bed, BedPatientDetail, BedReservation, BedZone, EmergencyPatient } from "@/types";
import { mockBeds, mockEmergencyPatients, bedDetailFor, reservationFor } from "@/mock/beds";
import { delay } from "./http";

/** 구역별 병상 집계 결과. */
export interface BedSummary {
  zone: BedZone;
  total: number;
  occupied: number;
  available: number;
}

/** 병상/응급환자 서비스 (Facade). */
class BedService {
  async listBeds(): Promise<Bed[]> {
    return delay([...mockBeds]);
  }

  async listEmergencyPatients(): Promise<EmergencyPatient[]> {
    return delay([...mockEmergencyPatients]);
  }

  /** 입실 환자 상세(처방·검사·AKI 평가). 사용중 병상이 아니면 null. */
  detailOf(bed: Bed): BedPatientDetail | null {
    return bedDetailFor(bed);
  }

  /** 예약 병상의 예약 정보. reserved 가 아니면 null. */
  reservationOf(bed: Bed): BedReservation | null {
    return reservationFor(bed);
  }

  /** 구역별 총/사용중/잔여 집계 — KPI·보드 헤더에 사용. */
  summarize(beds: Bed[], zone: BedZone): BedSummary {
    const z = beds.filter((b) => b.zone === zone);
    const occupied = z.filter((b) => b.state === "occupied").length;
    const available = z.filter((b) => b.state === "available").length;
    return { zone, total: z.length, occupied, available };
  }
}

export const bedService = new BedService();
