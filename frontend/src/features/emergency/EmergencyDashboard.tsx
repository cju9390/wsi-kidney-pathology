import { useEffect, useMemo, useState } from "react";
import { Ambulance, BedDouble, BedSingle, Activity, HeartPulse, Sparkles, CalendarClock, CalendarPlus } from "lucide-react";
import type { Bed, BedPatientDetail, BedReservation, BedZone, EmergencyPatient } from "@/types";
import { ACUITY_LABEL } from "@/types";
import { bedService } from "@/services/bedService";
import { acuityTone } from "@/lib/statusTone";
import { formatTime } from "@/lib/format";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { DataTable, type Column } from "@/components/common/DataTable";
import { StatusBadge } from "@/components/common/StatusBadge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useNotificationStore } from "@/store/notificationStore";
import { useAuthStore } from "@/store/authStore";
import { eventBus } from "@/features/notification/events";
import { BedBoard } from "./BedBoard";
import { AdmissionModal } from "./AdmissionModal";
import { BedDetailModal } from "./BedDetailModal";
import { ReservationModal } from "./ReservationModal";
import { ReservationCreateModal } from "./ReservationCreateModal";

const ZONES: BedZone[] = ["er", "icu", "ward", "isolation"];
const ACUITY_ORDER = { critical: 0, urgent: 1, stable: 2 };

/** 응급의학과 — 병상 현황 관제 + 응급환자 우선순위 + 입원(Admission). */
export function EmergencyDashboard() {
  const [beds, setBeds] = useState<Bed[]>([]);
  const [patients, setPatients] = useState<EmergencyPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [admissionBed, setAdmissionBed] = useState<Bed | null>(null);
  const [detailBed, setDetailBed] = useState<Bed | null>(null);
  const [reserveBed, setReserveBed] = useState<Bed | null>(null);
  const [createReserveOpen, setCreateReserveOpen] = useState(false);
  // 방금 예약 등록된 병상 — 보드에서 잠시 강조 + 해당 위치로 스크롤.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // 직접 등록한 예약(병상 id → 예약). 시드(mock) 예약보다 우선 조회.
  const [reservations, setReservations] = useState<Record<string, BedReservation>>({});
  const notify = useNotificationStore((s) => s.notify);
  const userName = useAuthStore((s) => s.user?.name ?? "응급의학과");

  /** 예약 정보 조회 — 직접 등록분 우선, 없으면 mock 시드. */
  const reservationOf = (bed: Bed): BedReservation | null => reservations[bed.id] ?? bedService.reservationOf(bed);

  /** 직접 예약 등록 — 사용 가능 병상을 예약(reserved) 상태로 전환. */
  function createReservation(bedId: string, reservation: BedReservation) {
    setReservations((prev) => ({ ...prev, [bedId]: reservation }));
    setBeds((prev) => prev.map((b) => (b.id === bedId ? { ...b, state: "reserved", patientName: null } : b)));
    const bed = beds.find((b) => b.id === bedId);
    notify({ severity: "INFO", department: "emergency", title: "병상 예약 등록", message: `${bed?.label ?? bedId} 병상이 ${reservation.patientName} 환자로 예약되었습니다.` });
    setHighlightId(bedId); // 보드에서 위치 강조(아래 effect 가 스크롤)
  }

  // 예약 등록된 병상으로 스크롤 + 3초 후 강조 해제
  useEffect(() => {
    if (!highlightId) return;
    document.getElementById(`bed-${highlightId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = window.setTimeout(() => setHighlightId(null), 4500);
    return () => window.clearTimeout(t);
  }, [highlightId]);

  /** 예약 취소 — 예약 병상을 사용 가능(available)으로 해제. */
  function cancelReservation(bed: Bed) {
    setBeds((prev) => prev.map((b) => (b.id === bed.id ? { ...b, state: "available", patientName: null } : b)));
    setReservations((prev) => {
      const next = { ...prev };
      delete next[bed.id];
      return next;
    });
    notify({ severity: "INFO", department: "emergency", title: "예약 취소", message: `${bed.label} 병상 예약이 취소되어 사용 가능 상태로 전환되었습니다.` });
    setReserveBed(null);
  }

  // 사용중 병상 상세(처방·검사·AKI 평가) 조회. AKI 위험이면 보드 빨강 + 협진 패널.
  const detailOf = (bed: Bed): BedPatientDetail | null => bedService.detailOf(bed);
  const isAki = (bed: Bed): boolean => !!detailOf(bed)?.akiRisk;

  /**
   * 응급 협진 요청(자동) — AKI 위험 항목을 근거로 신장내과에 협진을 요청한다.
   * aki.emergencyConsult 이벤트 발행 → 신장내과 CRITICAL 모달로 리포트 전달(Observer).
   * 요청자(응급의학과) 본인에게는 확인용 INFO 토스트.
   */
  function requestConsult(bed: Bed, detail: BedPatientDetail) {
    eventBus.publish({
      type: "aki.emergencyConsult",
      patientName: bed.patientName ?? "환자",
      bedLabel: bed.label,
      report: detail.treatmentReport ?? `${bed.patientName} 환자 AKI 위험 — 신장내과 평가가 필요합니다.`,
    });
    notify({
      severity: "INFO",
      department: "emergency",
      title: "신장내과 협진 요청 전송",
      message: `${bed.patientName}(${bed.label}) 응급 협진을 신장내과에 요청했습니다.`,
    });
    setDetailBed(null);
  }

  /**
   * 입원 처리(프론트): 선택 병상을 OCCUPIED 로 전이하고 환자명을 배정한다.
   * 도메인 이벤트(patient.registered)를 발행 → 응급의학과 INFO 토스트로 알림(Observer).
   * (백엔드 연동 시: Admission API 호출 + Kafka BedStatusChanged 이벤트로 교체)
   */
  function admit(patientName: string) {
    if (!admissionBed) return;
    setBeds((prev) => prev.map((b) => (b.id === admissionBed.id ? { ...b, state: "occupied", patientName } : b)));
    eventBus.publish({ type: "patient.registered", patientName });
    notify({ severity: "INFO", department: "emergency", title: "병상 배정 완료", message: `${patientName} 환자가 ${admissionBed.label} 병상에 배정되었습니다.` });
    setAdmissionBed(null);
  }

  useEffect(() => {
    Promise.all([bedService.listBeds(), bedService.listEmergencyPatients()]).then(([b, p]) => {
      setBeds(b);
      setPatients(p);
      setLoading(false);
    });
  }, []);

  const summary = useMemo(() => {
    const all = bedService.summarize(beds, "er");
    const total = beds.length;
    const occupied = beds.filter((b) => b.state === "occupied").length;
    const icu = bedService.summarize(beds, "icu");
    void all;
    return { total, occupied, available: total - occupied, icu };
  }, [beds]);

  // ICU 잔여 병상 수가 바뀔 때마다 상단 배너를 실제 개수로 갱신(개수별 색상은 배너가 처리).
  const icuAvailable = summary.icu.available;
  useEffect(() => {
    if (loading) return;
    eventBus.publish({ type: "icu.bedShortage", remaining: icuAvailable });
  }, [icuAvailable, loading]);

  const sortedPatients = useMemo(
    () => [...patients].sort((a, b) => ACUITY_ORDER[a.acuity] - ACUITY_ORDER[b.acuity]),
    [patients],
  );

  const columns: Column<EmergencyPatient>[] = [
    {
      key: "acuity",
      header: "위험도",
      render: (p) => <StatusBadge label={ACUITY_LABEL[p.acuity]} tone={acuityTone[p.acuity]} dot />,
    },
    { key: "name", header: "환자", render: (p) => <span className="font-medium">{p.name}</span> },
    { key: "demo", header: "성별/나이", render: (p) => `${p.sex === "M" ? "남" : "여"} / ${p.age}` },
    { key: "arrivedAt", header: "도착", render: (p) => formatTime(p.arrivedAt) },
    { key: "chiefComplaint", header: "주호소", render: (p) => <span className="text-muted-foreground">{p.chiefComplaint}</span> },
    { key: "status", header: "현재 상태" },
    { key: "attending", header: "담당의" },
  ];

  if (loading) return <LoadingSpinner label="병상 현황 불러오는 중" />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader icon={Ambulance} title="응급의학과 관제" subtitle="병상 현황 · 수용 가능 여부 · 응급 환자 우선순위" />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <StatCard label="총 병상" value={summary.total} unit="개" icon={BedDouble} tone="accent" />
        <StatCard label="사용중" value={summary.occupied} unit="개" icon={BedSingle} tone="warning" />
        <StatCard label="잔여 병상" value={summary.available} unit="개" icon={BedDouble} tone="success" />
        <StatCard label="ICU 총" value={summary.icu.total} unit="개" icon={Activity} tone="accent" />
        <StatCard label="ICU 사용중" value={summary.icu.occupied} unit="개" icon={HeartPulse} tone="warning" />
        <StatCard
          label="ICU 잔여"
          value={summary.icu.available}
          unit="개"
          icon={Activity}
          tone={summary.icu.available === 0 ? "danger" : "success"}
          hint={summary.icu.available === 0 ? "수용 불가" : undefined}
        />
      </div>

      <Card className="mb-5">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>병상 현황 보드</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setCreateReserveOpen(true)}>
              <CalendarPlus className="size-3.5" /> 예약 등록
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-success/40 bg-success/15" /> 사용 가능</span>
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-warning/45 bg-warning/20" /> 사용중</span>
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-destructive/50 bg-destructive/15" /> AKI 위험</span>
            <span className="flex items-center gap-1"><Sparkles className="size-3" /> 정리중</span>
            <span className="flex items-center gap-1"><CalendarClock className="size-3" /> 예약</span>
            <span className="ml-1">빈 병상(＋) 입원 · 사용중 병상 상세 · 예약 병상 확인</span>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {ZONES.map((z) => (
            <BedBoard key={z} zone={z} beds={beds} onAdmit={setAdmissionBed} onInspect={setDetailBed} onReserve={setReserveBed} isAki={isAki} highlightId={highlightId} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>응급 환자 리스트 (위험도순)</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            data={sortedPatients}
            rowKey={(p) => p.id}
            rowTone={(p) => (p.acuity === "critical" ? "critical" : p.acuity === "urgent" ? "warning" : null)}
          />
        </CardContent>
      </Card>

      <AdmissionModal
        bed={admissionBed}
        patients={patients}
        open={admissionBed !== null}
        onOpenChange={(o) => !o && setAdmissionBed(null)}
        onAdmit={admit}
      />

      <BedDetailModal
        bed={detailBed}
        detail={detailBed ? detailOf(detailBed) : null}
        open={detailBed !== null}
        onOpenChange={(o) => !o && setDetailBed(null)}
        onRequestConsult={requestConsult}
      />

      <ReservationModal
        bed={reserveBed}
        reservation={reserveBed ? reservationOf(reserveBed) : null}
        open={reserveBed !== null}
        onOpenChange={(o) => !o && setReserveBed(null)}
        onCancelReservation={cancelReservation}
      />

      <ReservationCreateModal
        beds={beds}
        userName={userName}
        open={createReserveOpen}
        onOpenChange={setCreateReserveOpen}
        onCreate={createReservation}
      />
    </div>
  );
}
