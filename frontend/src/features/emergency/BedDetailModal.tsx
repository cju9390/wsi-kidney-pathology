import { BedDouble, Activity, FlaskConical, ClipboardList, AlertOctagon, Stethoscope } from "lucide-react";
import type { Bed, BedLab, BedPatientDetail } from "@/types";
import { BED_ZONE_LABEL } from "@/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/** 검사 이상치 색상 — 정상범위 벗어난 값만 강조(EMR: 색은 보조). */
const labFlagCls: Record<BedLab["flag"], string> = {
  normal: "text-foreground",
  high: "text-destructive font-semibold",
  low: "text-info font-semibold",
};

/** 현재 처방(약물) 목록. */
function Medications({ detail }: { detail: BedPatientDetail }) {
  return (
    <section>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <ClipboardList className="size-3.5" /> 현재 처방
      </p>
      <div className="flex flex-col gap-1">
        {detail.medications.map((m, i) => (
          <div key={i} className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-2.5 py-1.5">
            <span className="text-xs text-foreground">
              <span className="font-medium">{m.name}</span>
              <span className="ml-1.5 text-muted-foreground">{m.dose} · {m.route}</span>
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">{m.status}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** 혈액/검사 결과 그리드. */
function Labs({ detail }: { detail: BedPatientDetail }) {
  return (
    <section>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <FlaskConical className="size-3.5" /> 혈액 검사
      </p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {detail.labs.map((l, i) => (
          <div key={i} className="rounded-md border border-border bg-muted/30 px-2.5 py-1.5">
            <p className="text-[10px] text-muted-foreground">{l.label}</p>
            <p className={cn("text-sm", labFlagCls[l.flag])}>
              {l.value}
              {l.unit && <span className="ml-0.5 text-[10px] font-normal text-muted-foreground">{l.unit}</span>}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * 병상 상세 모달.
 * - 일반 입실: 현재 처방 + 혈액 검사 표시.
 * - AKI 위험(akiRisk): 좌(직전 입력 + 처방/검사) · 우(처치 리포트 + 우선 처치 + 신장내과 협진 요청) 2단.
 */
export function BedDetailModal({
  bed,
  detail,
  open,
  onOpenChange,
  onRequestConsult,
}: {
  bed: Bed | null;
  detail: BedPatientDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestConsult: (bed: Bed, detail: BedPatientDetail) => void;
}) {
  if (!bed || !detail) return null;
  const aki = detail.akiRisk;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(aki ? "max-w-3xl" : "max-w-lg")}>
        <DialogHeader>
          <div
            className={cn(
              "mb-1 flex size-10 items-center justify-center rounded-lg",
              aki ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning",
            )}
          >
            <BedDouble className="size-5" />
          </div>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {bed.patientName} · {bed.label}
            {aki && (
              <Badge tone="danger">
                <AlertOctagon className="size-3" /> {detail.akiStage ?? "AKI 위험"}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {BED_ZONE_LABEL[bed.zone]} · {detail.diagnosis} · 담당 {detail.attending}
          </DialogDescription>
        </DialogHeader>

        {aki ? (
          <div className="grid gap-4 md:grid-cols-2">
            {/* 좌: 직전 입력 정보 + 처방/검사 */}
            <div className="flex flex-col gap-4">
              {detail.recentInputs && detail.recentInputs.length > 0 && (
                <section>
                  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Activity className="size-3.5" /> 직전 입력 정보
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {detail.recentInputs.map((v, i) => (
                      <div key={i} className="rounded-md border border-border bg-muted/30 px-2.5 py-1.5">
                        <p className="text-[10px] text-muted-foreground">{v.label}</p>
                        <p className="text-sm text-foreground">{v.value}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <Medications detail={detail} />
              <Labs detail={detail} />
            </div>

            {/* 우: 처치 리포트 + 우선 처치 + 협진 요청 */}
            <div className="flex flex-col gap-3 rounded-lg border-2 border-destructive/40 bg-destructive/5 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                <AlertOctagon className="size-4" /> 처치 권고 리포트
              </p>
              <p className="text-xs leading-relaxed text-foreground">{detail.treatmentReport}</p>

              {detail.treatmentItems && detail.treatmentItems.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-muted-foreground">우선 처치 항목</p>
                  <ul className="flex flex-col gap-1">
                    {detail.treatmentItems.map((t, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-xs text-foreground">
                        <span className="mt-1 size-1.5 shrink-0 rounded-full bg-destructive" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Button
                variant="destructive"
                size="sm"
                className="mt-1"
                onClick={() => onRequestConsult(bed, detail)}
              >
                <Stethoscope className="size-3.5" /> 신장내과 응급 협진 요청
              </Button>
              <p className="text-[10px] text-muted-foreground">현재 위험 항목을 근거로 신장내과에 즉시 협진을 요청합니다.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Medications detail={detail} />
            <Labs detail={detail} />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
