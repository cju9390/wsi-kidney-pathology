import type { LabValue, Patient } from "@/types";

/** 정상범위 기준 flag 계산 헬퍼. */
function lab(
  key: string,
  label: string,
  value: number,
  unit: string,
  refLow: number | null,
  refHigh: number | null,
): LabValue {
  let flag: LabValue["flag"] = "normal";
  if (refHigh !== null && value > refHigh) flag = "high";
  else if (refLow !== null && value < refLow) flag = "low";
  return { key, label, value, unit, refLow, refHigh, flag };
}

export const mockPatients: Patient[] = [
  {
    id: "p-001",
    mrn: "AKI-100231",
    name: "정환자",
    sex: "M",
    age: 64,
    diagnosis: "급성 신손상 (AKI stage 2)",
    admittedAt: "2026-06-09T10:20:00",
    attending: "홍신장",
    room: "본관 7동 712호",
    labs: [
      lab("cr", "Creatinine", 2.8, "mg/dL", 0.7, 1.3),
      lab("egfr", "eGFR", 26, "mL/min", 60, null),
      lab("bun", "BUN", 48, "mg/dL", 8, 20),
      lab("na", "Na", 134, "mmol/L", 135, 145),
      lab("k", "K", 5.4, "mmol/L", 3.5, 5.1),
      lab("hco3", "HCO3", 18, "mmol/L", 22, 29),
      lab("alb", "Albumin", 3.2, "g/dL", 3.5, 5.2),
      lab("upcr", "UPCR", 2.1, "g/g", 0, 0.2),
    ],
    trend: [
      { date: "2026-06-09", creatinine: 1.6, egfr: 48, bun: 28 },
      { date: "2026-06-10", creatinine: 2.0, egfr: 38, bun: 34 },
      { date: "2026-06-11", creatinine: 2.4, egfr: 31, bun: 41 },
      { date: "2026-06-12", creatinine: 2.7, egfr: 28, bun: 45 },
      { date: "2026-06-13", creatinine: 2.8, egfr: 26, bun: 48 },
    ],
  },
  {
    id: "p-002",
    mrn: "AKI-100244",
    name: "한복막",
    sex: "F",
    age: 52,
    diagnosis: "사구체신염 의증, 단백뇨",
    admittedAt: "2026-06-11T08:00:00",
    attending: "홍신장",
    room: "본관 7동 715호",
    labs: [
      lab("cr", "Creatinine", 1.7, "mg/dL", 0.6, 1.1),
      lab("egfr", "eGFR", 42, "mL/min", 60, null),
      lab("bun", "BUN", 26, "mg/dL", 8, 20),
      lab("na", "Na", 138, "mmol/L", 135, 145),
      lab("k", "K", 4.2, "mmol/L", 3.5, 5.1),
      lab("hco3", "HCO3", 23, "mmol/L", 22, 29),
      lab("alb", "Albumin", 2.8, "g/dL", 3.5, 5.2),
      lab("upcr", "UPCR", 3.6, "g/g", 0, 0.2),
    ],
    trend: [
      { date: "2026-06-11", creatinine: 1.5, egfr: 48, bun: 22 },
      { date: "2026-06-12", creatinine: 1.6, egfr: 45, bun: 24 },
      { date: "2026-06-13", creatinine: 1.7, egfr: 42, bun: 26 },
    ],
  },
  {
    id: "p-003",
    mrn: "AKI-100258",
    name: "오신우",
    sex: "M",
    age: 71,
    diagnosis: "만성 신질환 급성 악화 (CKD on AKI)",
    admittedAt: "2026-06-07T15:45:00",
    attending: "홍신장",
    room: "본관 7동 720호",
    labs: [
      lab("cr", "Creatinine", 3.9, "mg/dL", 0.7, 1.3),
      lab("egfr", "eGFR", 17, "mL/min", 60, null),
      lab("bun", "BUN", 62, "mg/dL", 8, 20),
      lab("na", "Na", 131, "mmol/L", 135, 145),
      lab("k", "K", 5.9, "mmol/L", 3.5, 5.1),
      lab("hco3", "HCO3", 16, "mmol/L", 22, 29),
      lab("alb", "Albumin", 3.0, "g/dL", 3.5, 5.2),
      lab("upcr", "UPCR", 1.4, "g/g", 0, 0.2),
    ],
    trend: [
      { date: "2026-06-07", creatinine: 3.1, egfr: 22, bun: 50 },
      { date: "2026-06-09", creatinine: 3.4, egfr: 20, bun: 55 },
      { date: "2026-06-11", creatinine: 3.7, egfr: 18, bun: 59 },
      { date: "2026-06-13", creatinine: 3.9, egfr: 17, bun: 62 },
    ],
  },
];
