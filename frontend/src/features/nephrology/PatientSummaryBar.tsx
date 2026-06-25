import { Microscope, ArrowUp, ArrowDown, Minus, Activity } from "lucide-react";
import type { LabValue, Patient } from "@/types";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/common/StatusBadge";
import { cn } from "@/lib/cn";
import { assessAki } from "./akiAssessment";

/** AKI 핵심 검사값 칩 — 큰 숫자 + 정상범위 대비 화살표(상승=빨강/하강=파랑). */
function KeyLabChip({ lab }: { lab: LabValue }) {
  const Arrow = lab.flag === "high" ? ArrowUp : lab.flag === "low" ? ArrowDown : Minus;
  const color = lab.flag === "high" ? "text-destructive" : lab.flag === "low" ? "text-accent" : "text-muted-foreground";
  return (
    <div className="flex min-w-[88px] flex-col rounded-lg border border-border bg-card px-3 py-2">
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{lab.label}</span>
      <span className={cn("flex items-center gap-1 text-lg font-bold leading-tight", color)}>
        {lab.value}
        <Arrow className="size-3.5" />
      </span>
      <span className="text-[9px] text-muted-foreground/70">{lab.unit}</span>
    </div>
  );
}

/**
 * 환자 핵심 요약 바 (최상단·전폭) — 신장내과에서 가장 중요한 정보를 한눈에.
 * 식별정보 + AKI 단계/위험 배지 + 핵심 검사(Cr·eGFR·BUN·K) 칩 + 협진 요청.
 */
export function PatientSummaryBar({ patient, onConsult }: { patient: Patient; onConsult: () => void }) {
  const aki = assessAki(patient);
  const keyKeys = ["cr", "egfr", "bun", "k"];
  const keyLabs = keyKeys.map((k) => patient.labs.find((l) => l.key === k)).filter(Boolean) as LabValue[];

  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4",
        aki.risk === "high" ? "border-destructive/40" : aki.risk === "moderate" ? "border-warning/40" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* 식별 + AKI 상태 */}
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex size-11 items-center justify-center rounded-lg",
              aki.risk === "high" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
            )}
          >
            <Activity className="size-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-foreground">{patient.name}</h2>
              <span className="text-xs text-muted-foreground">
                {patient.sex === "M" ? "남" : "여"} · {patient.age}세 · {patient.mrn}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge label={`${aki.stage} · ${aki.riskLabel}`} tone={aki.tone} dot />
              <span className="text-xs text-muted-foreground">{patient.diagnosis}</span>
            </div>
          </div>
        </div>

        <Button size="sm" onClick={onConsult}>
          <Microscope className="size-3.5" /> 병리 협진 요청
        </Button>
      </div>

      {/* 핵심 검사 칩 */}
      <div className="mt-3 flex flex-wrap gap-2">
        {keyLabs.map((l) => (
          <KeyLabChip key={l.key} lab={l} />
        ))}
        <div className="flex flex-col justify-center rounded-lg border border-dashed border-border px-3 py-2 text-[10px] text-muted-foreground">
          <span>담당의 {patient.attending}</span>
          <span>입원 {patient.admittedAt.slice(5, 10)}</span>
        </div>
      </div>
    </div>
  );
}
