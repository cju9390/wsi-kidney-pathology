import { useState } from "react";
import { BedDouble, UserPlus, UserCheck } from "lucide-react";
import type { Bed, EmergencyPatient } from "@/types";
import { BED_ZONE_LABEL, ACUITY_LABEL } from "@/types";
import { acuityTone } from "@/lib/statusTone";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/common/StatusBadge";
import { cn } from "@/lib/cn";

type Mode = "existing" | "new";

/**
 * 입원(Admission) 모달 — 빈 병상 클릭 시 환자 배정.
 * 기존 응급환자 선택 또는 신규 환자 등록 → onAdmit 으로 Admission 생성(병상 OCCUPIED 전이).
 */
export function AdmissionModal({
  bed,
  patients,
  open,
  onOpenChange,
  onAdmit,
}: {
  bed: Bed | null;
  patients: EmergencyPatient[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdmit: (patientName: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("existing");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newAge, setNewAge] = useState("");
  const [newSex, setNewSex] = useState<"M" | "F">("M");

  if (!bed) return null;

  const canConfirm = mode === "existing" ? !!selectedId : newName.trim().length >= 2;

  function confirm() {
    if (!bed) return;
    const name = mode === "existing" ? patients.find((p) => p.id === selectedId)?.name ?? "환자" : newName.trim();
    onAdmit(name);
    onOpenChange(false);
    setSelectedId(null);
    setNewName("");
    setNewAge("");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <BedDouble className="size-5" />
          </div>
          <DialogTitle>병상 배정 · {bed.label}</DialogTitle>
          <DialogDescription>
            {BED_ZONE_LABEL[bed.zone]} {bed.label.split("-")[1]}번 자리에 입원시킬 환자를 선택하거나 신규 등록하세요.
          </DialogDescription>
        </DialogHeader>

        {/* 모드 전환 */}
        <div className="mb-3 flex rounded-lg bg-secondary p-1">
          {([
            { m: "existing" as Mode, icon: UserCheck, label: "기존 환자 선택" },
            { m: "new" as Mode, icon: UserPlus, label: "신규 등록" },
          ]).map(({ m, icon: Icon, label }) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors",
                mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>

        {mode === "existing" ? (
          <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
            {patients.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">대기 중인 응급 환자가 없습니다.</p>
            ) : (
              patients.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cn(
                    "flex items-center justify-between rounded-md border px-3 py-2 text-left transition-colors",
                    p.id === selectedId ? "border-primary/50 bg-primary/5" : "border-border hover:bg-muted/60",
                  )}
                >
                  <span>
                    <span className="text-sm font-medium text-foreground">{p.name}</span>
                    <span className="ml-2 text-[11px] text-muted-foreground">
                      {p.sex === "M" ? "남" : "여"}/{p.age} · {p.chiefComplaint}
                    </span>
                  </span>
                  <StatusBadge label={ACUITY_LABEL[p.acuity]} tone={acuityTone[p.acuity]} />
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <Label>환자명</Label>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="실명 (2자 이상)" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>나이</Label>
                <Input type="number" value={newAge} onChange={(e) => setNewAge(e.target.value)} placeholder="예: 64" />
              </div>
              <div>
                <Label>성별</Label>
                <Select value={newSex} onChange={(e) => setNewSex(e.target.value as "M" | "F")}>
                  <option value="M">남</option>
                  <option value="F">여</option>
                </Select>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            취소
          </Button>
          <Button size="sm" onClick={confirm} disabled={!canConfirm}>
            <BedDouble className="size-3.5" /> 입원 (병상 배정)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
