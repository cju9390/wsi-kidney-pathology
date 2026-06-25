import type { Bed, BedPatientDetail, BedReservation, BedState, BedZone, EmergencyPatient } from "@/types";

/** 구역별 병상 자동 생성 — (구역, 개수, 상태 분포)로 데모 보드 구성. */
function makeBeds(zone: BedZone, prefix: string, states: BedState[], names: (string | null)[]): Bed[] {
  return states.map((state, i) => ({
    id: `${prefix}-${i + 1}`,
    zone,
    label: `${prefix}-${String(i + 1).padStart(2, "0")}`,
    state,
    patientName: state === "occupied" ? names[i] ?? "환자" : null,
  }));
}

export const mockBeds: Bed[] = [
  ...makeBeds(
    "er",
    "ER",
    ["occupied", "occupied", "occupied", "available", "occupied", "cleaning", "available", "occupied"],
    ["정환자", "강복통", "윤외상", null, "서호흡", null, null, "노발열"],
  ),
  ...makeBeds(
    "icu",
    "ICU",
    ["occupied", "occupied", "occupied", "occupied", "occupied", "reserved"],
    ["오신우", "임패혈", "조심정", "백신부", "남뇌출", null],
  ),
  ...makeBeds(
    "ward",
    "W7",
    ["occupied", "occupied", "available", "occupied", "available", "available", "occupied", "reserved"],
    ["한복막", "정환자", null, "오신우", null, null, "문투석", null],
  ),
  ...makeBeds("isolation", "ISO", ["occupied", "available", "available", "cleaning"], ["배격리", null, null, null]),
];

/**
 * 입실 환자 상세(병상 id → 처방·검사·AKI 평가). 병상 클릭 시 BedDetailModal 에 표시.
 * AKI 위험(akiRisk) 병상은 보드에서 빨강으로 강조되고 처치 리포트 + 신장내과 협진 패널을 노출한다.
 */
export const mockBedDetails: Record<string, BedPatientDetail> = {
  // ── AKI 고위험: 노발열(응급실) ──
  "ER-8": {
    diagnosis: "패혈증 의증, 급성 신손상(AKI)",
    attending: "김응급",
    admittedAt: "2026-06-14T08:05:00",
    akiRisk: true,
    akiStage: "AKI Stage 3 (KDIGO)",
    medications: [
      { name: "생리식염수 (0.9% NaCl)", dose: "1,000 mL", route: "IV", status: "투여중" },
      { name: "Piperacillin/Tazobactam", dose: "4.5 g q8h", route: "IV", status: "투여중" },
      { name: "Furosemide", dose: "40 mg", route: "IV", status: "1회 투여 (반응 없음)" },
    ],
    labs: [
      { label: "Creatinine", value: "3.8", unit: "mg/dL", flag: "high" },
      { label: "eGFR", value: "14", unit: "mL/min", flag: "low" },
      { label: "BUN", value: "62", unit: "mg/dL", flag: "high" },
      { label: "Potassium", value: "6.4", unit: "mmol/L", flag: "high" },
      { label: "pH", value: "7.21", unit: "", flag: "low" },
      { label: "Lactate", value: "4.2", unit: "mmol/L", flag: "high" },
    ],
    recentInputs: [
      { label: "혈압", value: "168/95 mmHg" },
      { label: "맥박", value: "112 bpm" },
      { label: "체온", value: "39.4 ℃" },
      { label: "SpO₂", value: "94 %" },
      { label: "소변량(6h)", value: "15 mL (무뇨)" },
      { label: "투여 수액", value: "생리식염수 1L (누적 2.5L)" },
    ],
    treatmentReport:
      "Cr 3.8 mg/dL·eGFR 14·K⁺ 6.4 mmol/L, 6시간 무뇨 및 대사성 산증(pH 7.21) 동반으로 KDIGO AKI Stage 3에 해당합니다. 이뇨제 무반응 + 고칼륨혈증으로 응급 혈액투석(HD)이 필요합니다.",
    treatmentItems: [
      "응급 혈액투석(HD) 준비 및 신장내과 협진",
      "고칼륨혈증 교정: 칼슘글루코네이트 + 인슐린/포도당",
      "수액 반응 재평가 (과부하 주의)",
      "시간당 소변량·전해질 1시간 간격 모니터링",
    ],
  },

  // ── AKI 고위험: 임패혈(ICU) ──
  "ICU-2": {
    diagnosis: "패혈성 쇼크, 핍뇨성 급성 신손상",
    attending: "이중환",
    admittedAt: "2026-06-13T22:40:00",
    akiRisk: true,
    akiStage: "AKI Stage 3 (KDIGO)",
    medications: [
      { name: "Norepinephrine", dose: "0.18 mcg/kg/min", route: "IV", status: "투여중" },
      { name: "Meropenem", dose: "1 g q8h", route: "IV", status: "투여중" },
      { name: "생리식염수", dose: "유지 80 mL/hr", route: "IV", status: "투여중" },
    ],
    labs: [
      { label: "Creatinine", value: "4.6", unit: "mg/dL", flag: "high" },
      { label: "eGFR", value: "11", unit: "mL/min", flag: "low" },
      { label: "Potassium", value: "5.9", unit: "mmol/L", flag: "high" },
      { label: "Lactate", value: "5.8", unit: "mmol/L", flag: "high" },
      { label: "HCO₃⁻", value: "14", unit: "mmol/L", flag: "low" },
    ],
    recentInputs: [
      { label: "혈압(MAP)", value: "62 mmHg (승압 중)" },
      { label: "맥박", value: "124 bpm" },
      { label: "소변량(6h)", value: "40 mL (핍뇨)" },
      { label: "CVP", value: "12 mmHg" },
      { label: "투여 수액", value: "누적 4.0L" },
    ],
    treatmentReport:
      "승압제 의존 패혈성 쇼크에 핍뇨성 AKI(Cr 4.6·eGFR 11)와 젖산산증(Lactate 5.8) 동반. 보존적 치료로 교정되지 않아 지속적 신대체요법(CRRT) 적용을 고려해야 합니다.",
    treatmentItems: [
      "지속적 신대체요법(CRRT) 적용 검토 — 신장내과 협진",
      "고칼륨혈증·산증 교정",
      "승압제 유지 하 용적 상태 재평가",
    ],
  },

  // ── AKI 위험: 문투석(일반병동, 유지투석 환자) ──
  "W7-7": {
    diagnosis: "말기신부전, 유지 혈액투석 중",
    attending: "박신장",
    admittedAt: "2026-06-12T10:00:00",
    akiRisk: true,
    akiStage: "ESRD on HD — 투석 간 고칼륨",
    medications: [
      { name: "Sevelamer", dose: "800 mg tid", route: "PO", status: "투여중" },
      { name: "Calcium polystyrene sulfonate", dose: "15 g", route: "PO", status: "1회 투여" },
      { name: "EPO (Darbepoetin)", dose: "40 mcg/week", route: "SC", status: "투여중" },
    ],
    labs: [
      { label: "Creatinine", value: "8.9", unit: "mg/dL", flag: "high" },
      { label: "Potassium", value: "6.1", unit: "mmol/L", flag: "high" },
      { label: "Phosphorus", value: "6.8", unit: "mg/dL", flag: "high" },
      { label: "Hb", value: "8.9", unit: "g/dL", flag: "low" },
    ],
    recentInputs: [
      { label: "혈압", value: "152/88 mmHg" },
      { label: "체중", value: "건체중 +2.4 kg" },
      { label: "마지막 투석", value: "2일 전" },
      { label: "소변량(24h)", value: "200 mL" },
    ],
    treatmentReport:
      "유지 혈액투석 환자로 투석 간 고칼륨혈증(K⁺ 6.1)과 용적 과부하(+2.4kg) 소견. 예정 외 추가 투석 일정 조정이 필요합니다.",
    treatmentItems: ["추가 혈액투석 일정 조정 — 신장내과 협진", "고칼륨혈증 응급 교정", "수분/염분 제한 교육"],
  },

  // ── 비-AKI 입실 예시 (처방/검사만 표시) ──
  "ER-2": {
    diagnosis: "우하복부 통증, 의증 충수염",
    attending: "김응급",
    admittedAt: "2026-06-14T07:48:00",
    akiRisk: false,
    medications: [
      { name: "Hartmann 용액", dose: "1,000 mL", route: "IV", status: "투여중" },
      { name: "Ketorolac", dose: "30 mg", route: "IV", status: "1회 투여" },
      { name: "Ceftriaxone", dose: "2 g", route: "IV", status: "투여중" },
    ],
    labs: [
      { label: "WBC", value: "14.2", unit: "10³/µL", flag: "high" },
      { label: "CRP", value: "8.6", unit: "mg/dL", flag: "high" },
      { label: "Creatinine", value: "0.8", unit: "mg/dL", flag: "normal" },
    ],
  },
  "ICU-1": {
    diagnosis: "급성 신우신염, 회복기",
    attending: "이중환",
    admittedAt: "2026-06-13T15:20:00",
    akiRisk: false,
    medications: [
      { name: "Ciprofloxacin", dose: "400 mg q12h", route: "IV", status: "투여중" },
      { name: "생리식염수", dose: "유지 60 mL/hr", route: "IV", status: "투여중" },
    ],
    labs: [
      { label: "Creatinine", value: "1.2", unit: "mg/dL", flag: "normal" },
      { label: "WBC", value: "9.8", unit: "10³/µL", flag: "normal" },
      { label: "체온", value: "37.1", unit: "℃", flag: "normal" },
    ],
  },
};

/**
 * 병상 → 입실 환자 상세 조회. 명시 데이터가 없는 사용중 병상은 기본 처방/검사로 보강하여
 * 어떤 사용중 병상을 클릭해도 정보가 표시되도록 한다(AKI 위험 아님).
 */
export function bedDetailFor(bed: Bed): BedPatientDetail | null {
  if (bed.state !== "occupied") return null;
  const explicit = mockBedDetails[bed.id];
  if (explicit) return explicit;
  return {
    diagnosis: "입원 경과 관찰 중",
    attending: "담당의 미지정",
    admittedAt: "2026-06-14T00:00:00",
    akiRisk: false,
    medications: [
      { name: "생리식염수 (0.9% NaCl)", dose: "유지 60 mL/hr", route: "IV", status: "투여중" },
      { name: "Acetaminophen", dose: "650 mg prn", route: "PO", status: "필요시" },
    ],
    labs: [
      { label: "Creatinine", value: "0.9", unit: "mg/dL", flag: "normal" },
      { label: "WBC", value: "7.4", unit: "10³/µL", flag: "normal" },
      { label: "Hb", value: "13.1", unit: "g/dL", flag: "normal" },
    ],
  };
}

/** 예약(reserved) 병상의 예약 정보(병상 id → 예약). */
export const mockReservations: Record<string, BedReservation> = {
  "ICU-6": {
    patientName: "정수술",
    reservedAt: "2026-06-14T06:30:00",
    scheduledAt: "2026-06-14T14:00:00",
    acceptedBy: "이중환 (ICU 당직)",
    requestedBy: "최외과 (외과)",
    note: "심장 수술 후 ICU 회복 예정 — 인공호흡기 자리 확보",
  },
  "W7-8": {
    patientName: "한이식",
    reservedAt: "2026-06-14T07:10:00",
    scheduledAt: "2026-06-14T18:00:00",
    acceptedBy: "박신장 (신장내과 당직)",
    requestedBy: "박신장 (신장내과)",
    note: "신장 이식 후 일반병동 전동 예정",
  },
};

/** 병상 → 예약 정보 조회. reserved 가 아니면 null(없으면 기본값 보강). */
export function reservationFor(bed: Bed): BedReservation | null {
  if (bed.state !== "reserved") return null;
  return (
    mockReservations[bed.id] ?? {
      patientName: "입실 예정 환자",
      reservedAt: "2026-06-14T08:00:00",
      scheduledAt: "2026-06-14T16:00:00",
      acceptedBy: "병동 당직",
      requestedBy: "담당의",
    }
  );
}

export const mockEmergencyPatients: EmergencyPatient[] = [
  {
    id: "ep-1",
    name: "서호흡",
    sex: "M",
    age: 68,
    arrivedAt: "2026-06-14T07:12:00",
    acuity: "critical",
    chiefComplaint: "호흡곤란, SpO2 88%",
    status: "ICU 배정 대기",
    attending: "김응급",
  },
  {
    id: "ep-2",
    name: "강복통",
    sex: "F",
    age: 34,
    arrivedAt: "2026-06-14T07:48:00",
    acuity: "urgent",
    chiefComplaint: "우하복부 통증, 의증 충수염",
    status: "CT 검사중",
    attending: "김응급",
  },
  {
    id: "ep-3",
    name: "노발열",
    sex: "M",
    age: 59,
    arrivedAt: "2026-06-14T08:05:00",
    acuity: "urgent",
    chiefComplaint: "고열 39.4도, 신기능 저하",
    status: "신장내과 협진 요청",
    attending: "김응급",
  },
  {
    id: "ep-4",
    name: "윤외상",
    sex: "M",
    age: 27,
    arrivedAt: "2026-06-14T06:30:00",
    acuity: "stable",
    chiefComplaint: "경미한 두부 열상",
    status: "처치 후 귀가 예정",
    attending: "김응급",
  },
];
