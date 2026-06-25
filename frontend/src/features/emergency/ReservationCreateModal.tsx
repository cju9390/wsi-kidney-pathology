import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import type { Bed, BedReservation } from "@/types";
import { BED_ZONE_LABEL } from "@/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";

/**
 * 예약 등록 모달 — 사용 가능 병상에 입실 예약을 직접 생성한다.
 * 병상 선택 + 환자명 + 입실 예정 일시 입력. 수락자/요청자는 현재 사용자로 자동 기록.
 */
export function ReservationCreateModal({
  beds,
  userName,
  open,
  onOpenChange,
  onCreate,
}: {
  beds: Bed[];
  userName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (bedId: string, reservation: BedReservation) => void;
}) {
  const available = beds.filter((b) => b.state === "available");
  const [bedId, setBedId] = useState("");
  const [patientName, setPatientName] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [note, setNote] = useState("");

  const canSubmit = !!bedId && patientName.trim().length >= 2 && !!scheduledAt;

  function reset() {
    setBedId("");
    setPatientName("");
    setScheduledAt("");
    setNote("");
  }

  function submit() {
    if (!canSubmit) return;
    onCreate(bedId, {
      patientName: patientName.trim(),
      reservedAt: new Date().toISOString(),
      scheduledAt: new Date(scheduledAt).toISOString(),
      acceptedBy: userName,
      requestedBy: userName,
      note: note.trim() || undefined,
    });
    reset();
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CalendarPlus className="size-5" />
          </div>
          <DialogTitle>병상 예약 등록</DialogTitle>
          <DialogDescription>사용 가능한 병상에 입실 예약을 등록합니다.</DialogDescription>
        </DialogHeader>

        {available.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">예약 가능한(사용 가능) 병상이 없습니다.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <Label>병상 선택</Label>
              <Select value={bedId} onChange={(e) => setBedId(e.target.value)}>
                <option value="">병상을 선택하세요</option>
                {available.map((b) => (
                  <option key={b.id} value={b.id}>
                    {BED_ZONE_LABEL[b.zone]} · {b.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>환자명</Label>
              <Input value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="실명 (2자 이상)" />
            </div>
            <div>
              <Label>입실 예정 일시</Label>
              <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
            </div>
            <div>
              <Label>비고 (선택)</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 수술 후 전동 예정" className="min-h-16" />
            </div>
            <p className="text-[11px] text-muted-foreground">수락자·요청자는 현재 사용자({userName})로 기록됩니다.</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            취소
          </Button>
          <Button size="sm" onClick={submit} disabled={!canSubmit}>
            <CalendarPlus className="size-3.5" /> 예약 등록
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
