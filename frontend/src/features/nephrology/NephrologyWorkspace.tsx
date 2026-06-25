import { useEffect, useState } from "react";
import { Stethoscope, FlaskConical, TrendingUp, Sparkles } from "lucide-react";
import type { LabValue, Patient } from "@/types";
import { patientService } from "@/services/patientService";
import { PageHeader } from "@/components/common/PageHeader";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { EmptyState } from "@/components/common/EmptyState";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { LabTrendChart } from "./LabTrendChart";
import { SoapDraftPanel } from "./SoapDraftPanel";
import { PatientSummaryBar } from "./PatientSummaryBar";
import { assessAki } from "./akiAssessment";
import { ConsultRequestModal } from "@/features/consult/ConsultRequestModal";
import { ConsultStatusCard } from "@/features/consult/ConsultStatusCard";
import { StatusBadge } from "@/components/common/StatusBadge";

const flagCls: Record<LabValue["flag"], string> = {
  normal: "text-foreground",
  high: "text-destructive font-semibold",
  low: "text-accent font-semibold",
};

/** 검사 결과 표 — 정상범위 벗어난 값은 색상 강조. */
function LabTable({ labs }: { labs: readonly LabValue[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
      {labs.map((l) => (
        <div key={l.key} className="rounded-md border border-border bg-muted/30 px-3 py-2">
          <p className="text-[11px] text-muted-foreground">{l.label}</p>
          <p className={cn("text-sm", flagCls[l.flag])}>
            {l.value}
            <span className="ml-0.5 text-[10px] font-normal text-muted-foreground">{l.unit}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

/** 신장내과 진료 — 환자 목록(좌) + 상세/검사/추이/AI초안/협진(중앙). */
export function NephrologyWorkspace() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [consultOpen, setConsultOpen] = useState(false);

  useEffect(() => {
    patientService.list().then((p) => {
      setPatients(p);
      setSelectedId(p[0]?.id ?? null);
      setLoading(false);
    });
  }, []);

  const patient = patients.find((p) => p.id === selectedId) ?? null;

  if (loading) return <LoadingSpinner label="환자 목록 불러오는 중" />;

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader icon={Stethoscope} title="신장내과 진료" subtitle="환자 상태 확인 · 진료 기록 · 병리 협진" />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
        {/* 좌측 환자 목록 레일 */}
        <Card className="h-fit lg:sticky lg:top-0">
          <CardHeader>
            <CardTitle>환자 목록</CardTitle>
          </CardHeader>
          <CardContent className="p-2">
            {patients.map((p) => {
              const a = assessAki(p);
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cn(
                    "mb-1 flex w-full flex-col gap-1 rounded-md border px-3 py-2 text-left transition-colors",
                    p.id === selectedId ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-muted/60",
                  )}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="text-sm font-medium text-foreground">
                      {p.name} <span className="text-[11px] font-normal text-muted-foreground">{p.sex === "M" ? "남" : "여"}/{p.age}</span>
                    </span>
                    <StatusBadge label={a.riskLabel} tone={a.tone} />
                  </span>
                  <span className="truncate text-[11px] text-muted-foreground">{p.diagnosis}</span>
                  <span className="text-[10px] text-muted-foreground/70">{p.mrn}</span>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* 메인 영역 — 구역 세분화 */}
        {patient ? (
          <div className="flex flex-col gap-4">
            {/* ① 최상단 전폭: 환자 핵심 요약(가장 중요) */}
            <PatientSummaryBar patient={patient} onConsult={() => setConsultOpen(true)} />

            {/* ② 좌상단 메인: 검사 결과 · 우상단: 추이 차트 */}
            <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
              <Card>
                <CardHeader className="flex-row items-center gap-2">
                  <FlaskConical className="size-4 text-primary" />
                  <CardTitle>검사 결과</CardTitle>
                </CardHeader>
                <CardContent>
                  <LabTable labs={patient.labs} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center gap-2">
                  <TrendingUp className="size-4 text-primary" />
                  <CardTitle>검사 결과 변화 추이</CardTitle>
                </CardHeader>
                <CardContent>
                  <LabTrendChart data={[...patient.trend]} />
                </CardContent>
              </Card>
            </div>

            {/* ③ 하단: AI SOAP · 협진 현황 */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="flex-row items-center gap-2">
                  <Sparkles className="size-4 text-primary" />
                  <CardTitle>AI 진료 초안 (SOAP)</CardTitle>
                </CardHeader>
                <CardContent>
                  <SoapDraftPanel patient={patient} />
                </CardContent>
              </Card>

              <ConsultStatusCard patientMrn={patient.mrn} />
            </div>

            <ConsultRequestModal patient={patient} open={consultOpen} onOpenChange={setConsultOpen} />
          </div>
        ) : (
          <EmptyState title="환자를 선택하세요" />
        )}
      </div>
    </div>
  );
}
