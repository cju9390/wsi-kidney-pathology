import { CalendarClock } from "lucide-react";
import type { Bed, BedReservation } from "@/types";
import { BED_ZONE_LABEL } from "@/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

/**
 * 예약 확인 모달 — 예약(reserved) 병상 클릭 시 표시.
 * 환자명·예약 일시·입실 예정·수락한 사람을 확인하고, 예약을 취소(병상 해제)할 수 있다.
 */
export function ReservationModal({
  bed,
  reservation,
  open,
  onOpenChange,
  onCancelReservation,
}: {
  bed: Bed | null;
  reservation: BedReservation | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelReservation: (bed: Bed) => void;
}) {
  if (!bed || !reservation) return null;

  const rows: { label: string; value: string }[] = [
    { label: "환자명", value: reservation.patientName },
    { label: "예약 일시", value: formatDateTime(reservation.reservedAt) },
    { label: "입실 예정", value: formatDateTime(reservation.scheduledAt) },
    { label: "수락한 사람", value: reservation.acceptedBy },
    { label: "요청자", value: reservation.requestedBy },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
            <CalendarClock className="size-5" />
          </div>
          <DialogTitle>예약 확인 · {bed.label}</DialogTitle>
          <DialogDescription>{BED_ZONE_LABEL[bed.zone]} · 입실 예약된 병상입니다.</DialogDescription>
        </DialogHeader>

        <dl className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between px-3 py-2">
              <dt className="text-[11px] text-muted-foreground">{r.label}</dt>
              <dd className="text-sm font-medium text-foreground">{r.value}</dd>
            </div>
          ))}
        </dl>

        {reservation.note && (
          <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">{reservation.note}</p>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onCancelReservation(bed)}>
            예약 취소
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            확인
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
