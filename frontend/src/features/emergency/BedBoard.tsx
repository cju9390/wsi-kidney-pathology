import { Plus, AlertTriangle, Sparkles, CalendarClock } from "lucide-react";
import type { Bed, BedZone } from "@/types";
import { BED_ZONE_LABEL, BED_STATE_LABEL } from "@/types";
import { cn } from "@/lib/cn";

/**
 * 병상 상태 색상(EMR 규칙).
 * available=녹(가능) / occupied=노랑(사용중) / cleaning·reserved=중성 회색.
 * AKI 위험 입실 병상은 아래에서 빨강으로 덮어쓴다(akiCls).
 */
const stateCls: Record<Bed["state"], string> = {
  available: "border-success/40 bg-success/10 text-success",
  occupied: "border-warning/45 bg-warning/15 text-warning",
  // 정리중 = 회색 채움 + "정리중" 라벨 / 예약 = 점선 테두리 + "예약" 라벨 (색이 아닌 표식으로 구분)
  cleaning: "border-border bg-muted text-muted-foreground",
  reserved: "border-dashed border-input bg-secondary text-muted-foreground",
};

/** AKI 위험 입실 병상 — 빨강 강조(색만이 아니라 ⚠ 아이콘 동반). */
const akiCls = "border-destructive/50 bg-destructive/10 text-destructive";

/**
 * 한 구역의 병상 보드 — 상태별 색상 셀 그리드.
 * 각 셀은 병동 약어 + 자리번호(예: ICU-03)를 표시한다.
 * - 빈 병상(available): 클릭 시 입원(Admission) 모달.
 * - 사용중(occupied): 클릭 시 환자 상세(처방·검사) 모달. AKI 위험이면 빨강 + ⚠ 표시.
 */
export function BedBoard({
  zone,
  beds,
  onAdmit,
  onInspect,
  onReserve,
  isAki,
  highlightId,
}: {
  zone: BedZone;
  beds: Bed[];
  onAdmit?: (bed: Bed) => void;
  onInspect?: (bed: Bed) => void;
  onReserve?: (bed: Bed) => void;
  isAki?: (bed: Bed) => boolean;
  /** 방금 변경(예약 등록)된 병상 — 잠시 강조 표시. */
  highlightId?: string | null;
}) {
  const z = beds.filter((b) => b.zone === zone);
  const available = z.filter((b) => b.state === "available").length;
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-foreground">{BED_ZONE_LABEL[zone]}</h3>
        <span className="text-[11px] text-muted-foreground">
          잔여 <span className={cn("font-semibold", available === 0 ? "text-destructive" : "text-success")}>{available}</span> / {z.length}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {z.map((b) => {
          const aki = b.state === "occupied" && !!isAki?.(b);
          const isAvailable = b.state === "available";
          const isOccupied = b.state === "occupied";
          const isReserved = b.state === "reserved";
          const clickable = (isAvailable && !!onAdmit) || (isOccupied && !!onInspect) || (isReserved && !!onReserve);
          const [, seat] = b.label.split("-");
          return (
            <button
              key={b.id}
              id={`bed-${b.id}`}
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (isAvailable) onAdmit?.(b);
                else if (isOccupied) onInspect?.(b);
                else if (isReserved) onReserve?.(b);
              }}
              title={`${BED_ZONE_LABEL[b.zone]} ${b.label} · ${BED_STATE_LABEL[b.state]}${b.patientName ? ` · ${b.patientName}` : ""}${aki ? " · AKI 위험" : ""}`}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center rounded-md border text-center transition-colors",
                aki ? akiCls : stateCls[b.state],
                clickable && "cursor-pointer",
                clickable && (aki ? "hover:ring-2 hover:ring-destructive/50" : isAvailable ? "hover:ring-2 hover:ring-success/50" : isReserved ? "hover:ring-2 hover:ring-ring/40" : "hover:ring-2 hover:ring-warning/50"),
                !clickable && "cursor-default",
                // 방금 예약 등록된 병상 — 잠시 강조(파란 테두리)로 위치를 알려준다
                b.id === highlightId && "z-10 ring-2 ring-primary ring-offset-2 ring-offset-background",
              )}
            >
              {aki && <AlertTriangle className="absolute right-0.5 top-0.5 size-3" />}
              <span className="text-[10px] font-bold leading-none">{seat}</span>
              {b.patientName ? (
                <span className="mt-0.5 max-w-full truncate px-0.5 text-[8px] leading-none">{b.patientName}</span>
              ) : isAvailable && onAdmit ? (
                <Plus className="mt-0.5 size-3" />
              ) : b.state === "cleaning" ? (
                <span className="mt-0.5 flex flex-col items-center leading-none">
                  <Sparkles className="size-3" />
                  <span className="mt-0.5 text-[8px]">정리중</span>
                </span>
              ) : isReserved ? (
                <span className="mt-0.5 flex flex-col items-center leading-none">
                  <CalendarClock className="size-3" />
                  <span className="mt-0.5 text-[8px]">예약</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
