import { useEffect, useMemo, useState } from "react";
import { Microscope, Save, CheckCircle2, Reply, FolderOpen, RefreshCw, Cpu } from "lucide-react";
import type { Consult, ConsultStatus, PathologyResult } from "@/types";
import { CONSULT_STATUS_LABEL, STAIN_LABEL } from "@/types";
import { useConsultStore } from "@/store/consultStore";
import { useNotificationStore } from "@/store/notificationStore";
import { useAuthStore } from "@/store/authStore";
import { eventBus } from "@/features/notification/events";
import { pathologyService } from "@/services/pathologyService";
import { consultStatusTone, urgencyTone } from "@/lib/statusTone";
import { URGENCY_LABEL } from "@/types";
import { formatRelative } from "@/lib/format";
import { StatusBadge } from "@/components/common/StatusBadge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { EmptyState } from "@/components/common/EmptyState";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea, Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { WSIViewer } from "./WSIViewer";
import { ToolboxRail } from "./ToolboxRail";
import { VunoResultPanel } from "./VunoResultPanel";
import ModelAnalysisDialog from "./ModelAnalysisDialog";
import { SlidePickerDialog } from "./SlidePickerDialog";

type StatusFilter = "all" | "pending" | "done";

interface SelectedSlide {
  slideId: string;
  stain:   "HE" | "MT";
}

/** 병리과 판독 — 협진 목록(좌) · WSI 뷰어+보고서(중앙) · 정량 분석(우). */
export function PathologyWorkspace() {
  const consults    = useConsultStore((s) => s.items);
  const loadConsults = useConsultStore((s) => s.load);
  const reply       = useConsultStore((s) => s.reply);
  const notify      = useNotificationStore((s) => s.notify);
  const user        = useAuthStore((s) => s.user);

  const [mockResults, setMockResults] = useState<PathologyResult[]>([]);
  const [loading, setLoading]         = useState(true);
  const [selectedId, setSelectedId]   = useState<string | null>(null);
  const [filter, setFilter]           = useState<StatusFilter>("all");
  const [pickerOpen, setPickerOpen]       = useState(false);
  const [analysisOpen, setAnalysisOpen]   = useState(false);

  // 실제 슬라이드 분석 상태
  const [selectedSlide, setSelectedSlide] = useState<SelectedSlide | null>(null);
  const [slideResult, setSlideResult]     = useState<PathologyResult | null>(null);
  const [analyzing, setAnalyzing]         = useState(false);
  const [analyzeError, setAnalyzeError]   = useState<string | null>(null);

  // 드로잉 도구
  const [tool, setTool]           = useState("pointer");
  const [drawColor, setDrawColor] = useState("#f97316");

  // AI 주목 타겟 선택
  const [selectedLayer, setSelectedLayer] = useState<string | null>(null);

  // 보고서 초안
  const [findings, setFindings]       = useState("");
  const [diagnosis, setDiagnosis]     = useState("");
  const [recommendation, setRecommendation] = useState("");

  useEffect(() => {
    Promise.all([loadConsults(), pathologyService.list()]).then(([, r]) => {
      setMockResults(r);
      setLoading(false);
    });
  }, [loadConsults]);

  useEffect(() => {
    if (!selectedId && consults.length) setSelectedId(consults[0].id);
  }, [consults, selectedId]);

  // 협진 기반 mock result (슬라이드 미선택 시 폴백)
  const mockResult = useMemo(
    () => mockResults.find((r) => r.consultId === selectedId) ?? null,
    [mockResults, selectedId],
  );

  // 실제 분석 결과 우선, 없으면 mock
  const result = slideResult ?? mockResult;
  const consult = consults.find((c) => c.id === selectedId) ?? null;

  // 보고서 초기화 — result 변경 시
  useEffect(() => {
    setSelectedLayer(null);
    setFindings(result?.report.findings ?? "");
    setDiagnosis(result?.report.diagnosis ?? "");
    setRecommendation("");
  }, [result]);

  const filtered = consults.filter((c) => {
    if (filter === "pending") return c.status === "requested" || c.status === "in_progress";
    if (filter === "done")    return c.status === "read"      || c.status === "replied";
    return true;
  });

  const statusCounts = useMemo(() => {
    const c = { requested: 0, in_progress: 0, read: 0, replied: 0 } as Record<ConsultStatus, number>;
    consults.forEach((x) => (c[x.status] += 1));
    return c;
  }, [consults]);

  const analyzed = !!result && result.metrics.some((m) => m.value !== null);

  function saveDraft() {
    eventBus.publish({ type: "pathology.readSaved", patientName: consult?.patientName ?? "환자" });
  }

  function sendReply() {
    if (!consult) return;
    reply(consult.id, {
      findings,
      diagnosis,
      recommendation,
      author:    user?.name ?? "병리과",
      repliedAt: new Date().toISOString(),
    });
    eventBus.publish({ type: "pathology.resultArrived", patientName: consult.patientName, mrn: consult.patientMrn });
    notify({ severity: "INFO", department: "pathology", title: "협진 회신 전송", message: `${consult.patientName} 협진 회신을 전송했습니다.` });
  }

  /** 슬라이드 선택 → 분석 API 호출 */
  async function handleSlideSelect(slideId: string, stain: "HE" | "MT") {
    setSelectedSlide({ slideId, stain });
    setSlideResult(null);
    setAnalyzeError(null);
    setAnalyzing(true);
    try {
      const res = await pathologyService.analyzeSlide(slideId, stain);
      setSlideResult(res);
    } catch (e) {
      setAnalyzeError(String(e));
    } finally {
      setAnalyzing(false);
    }
  }

  /** 분석 재실행 (캐시 무시) */
  async function reAnalyze() {
    if (!selectedSlide) return;
    setSlideResult(null);
    setAnalyzeError(null);
    setAnalyzing(true);
    try {
      const res = await pathologyService.analyzeSlide(selectedSlide.slideId, selectedSlide.stain, false);
      setSlideResult(res);
    } catch (e) {
      setAnalyzeError(String(e));
    } finally {
      setAnalyzing(false);
    }
  }

  if (loading) return <LoadingSpinner label="협진 목록 불러오는 중" />;

  return (
    <div className="w-full">
      <ModelAnalysisDialog open={analysisOpen} onClose={() => setAnalysisOpen(false)} />
      <SlidePickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSlideSelect}
      />

      {/* 헤더 + 협진 현황 통합 바 */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Microscope className="size-4" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-foreground">병리과 판독</h1>
            <p className="text-[10px] text-muted-foreground">신장 병리 · AI 정량 분석</p>
          </div>
        </div>
        {/* 협진 현황 인라인 뱃지 */}
        <div className="flex items-center gap-3">
          {([
            { status: "requested"   as ConsultStatus, hint: "대기" },
            { status: "in_progress" as ConsultStatus, hint: "진행" },
            { status: "read"        as ConsultStatus, hint: "회신 대기" },
            { status: "replied"     as ConsultStatus, hint: "완료" },
          ]).map(({ status, hint }) => (
            <div key={status} className="flex items-center gap-1.5">
              <StatusBadge label={hint} tone={consultStatusTone[status]} />
              <span className="text-sm font-bold text-foreground">{statusCounts[status]}</span>
              <span className="text-[10px] text-muted-foreground">건</span>
            </div>
          ))}
          <div className="ml-2 flex gap-1.5">
            <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
              <FolderOpen className="size-3.5" />
              {selectedSlide ? "슬라이드 변경" : "슬라이드 열기"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setAnalysisOpen(true)}>
              <Cpu className="size-3.5" /> AI 모델
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[220px_1fr_280px]">
        {/* 좌 레일 — 독립 스크롤 */}
        <div className="flex flex-col gap-3 overflow-y-auto" style={{ maxHeight: "calc(100vh - 120px)" }}>
          <Card>
            <CardHeader className="gap-1.5 pb-2 pt-3 px-3">
              <CardTitle className="text-sm">협진 요청</CardTitle>
              <div className="flex gap-1">
                {(["all", "pending", "done"] as StatusFilter[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[11px] font-medium",
                      filter === f
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {f === "all" ? "전체" : f === "pending" ? "대기/진행" : "완료"}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-2">
              {filtered.length === 0 ? (
                <EmptyState title="협진 요청이 없습니다" />
              ) : (
                filtered.map((c: Consult) => (
                  <button
                    key={c.id}
                    onClick={() => { setSelectedId(c.id); setSelectedSlide(null); setSlideResult(null); }}
                    className={cn(
                      "mb-1 flex w-full flex-col gap-1 rounded-md border px-2.5 py-1.5 text-left transition-colors",
                      c.id === selectedId
                        ? "border-primary/40 bg-primary/5"
                        : "border-transparent hover:bg-muted/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-medium text-foreground">{c.patientName}</span>
                      <StatusBadge label={CONSULT_STATUS_LABEL[c.status as ConsultStatus]} tone={consultStatusTone[c.status]} />
                    </div>
                    <span className="truncate text-[10px] text-muted-foreground">{c.diagnosis}</span>
                    <div className="flex items-center justify-between">
                      <StatusBadge label={URGENCY_LABEL[c.urgency]} tone={urgencyTone[c.urgency]} />
                      <span className="text-[10px] text-muted-foreground/70">{formatRelative(c.requestedAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          {result && (
            <Card>
              <CardHeader className="pb-2 pt-3 px-3"><CardTitle className="text-sm">Annotation</CardTitle></CardHeader>
              <CardContent className="px-3 pb-3">
                <ToolboxRail
                  layers={result?.layers ?? []}
                  selectedLayer={selectedLayer}
                  onLayerSelect={setSelectedLayer}
                  tool={tool}
                  onToolChange={setTool}
                  drawColor={drawColor}
                  onColorChange={setDrawColor}
                />
              </CardContent>
            </Card>
          )}
        </div>

        {/* 중앙: 뷰어 + 보고서 */}
        <div className="flex min-w-0 flex-col gap-3">
          {/* 환자/슬라이드 정보 슬림 바 */}
          {consult && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-card px-3 py-2">
              {[
                { label: "환자",    value: consult.patientName, sub: consult.patientMrn },
                { label: "슬라이드", value: selectedSlide ? selectedSlide.stain : (result?.stain ?? "—"), sub: selectedSlide?.slideId.slice(0, 16) ?? "mock" },
                { label: "패치 수",  value: analyzing ? "..." : (slideResult?.nPatches ?? "—"), sub: "n patches" },
                { label: "분석 상태", value: analyzing ? "분석 중" : slideResult ? "완료" : "대기", sub: slideResult ? (slideResult as any).model_label ?? "" : "" },
              ].map((s) => (
                <div key={s.label} className="flex items-baseline gap-1.5">
                  <span className="text-[10px] text-muted-foreground">{s.label}</span>
                  <span className="text-sm font-bold text-foreground">{s.value}</span>
                  {s.sub && <span className="text-[10px] text-muted-foreground/60">{s.sub}</span>}
                </div>
              ))}
            </div>
          )}

          {/* WSI 뷰어 */}
          <Card>
            <CardHeader className="flex-row items-center justify-between py-2 px-4">
              <CardTitle className="text-sm">
                WSI Viewer
                <span className="ml-2 font-normal text-muted-foreground">
                  {selectedSlide
                    ? `· ${selectedSlide.stain === "HE" ? "H&E (phikon-v2)" : "MT (Hibou-L)"}`
                    : result ? `· ${STAIN_LABEL[result.stain]}` : ""}
                </span>
              </CardTitle>
              <div className="flex items-center gap-1.5">
                {selectedSlide && (
                  <Button variant="ghost" size="sm" onClick={reAnalyze} disabled={analyzing}>
                    <RefreshCw className={cn("size-3.5", analyzing && "animate-spin")} />
                    재분석
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                  <FolderOpen className="size-3.5" /> 변경
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-2">
              <WSIViewer
                stain={(selectedSlide?.stain ?? (result?.stain === "TRI" ? "MT" : result?.stain === "HE" ? "HE" : "HE")) as "HE" | "MT"}
                slideId={selectedSlide?.slideId ?? null}
                attnOverlays={slideResult?.attnOverlays}
                metrics={slideResult?.metrics}
                tool={tool}
                drawColor={drawColor}
                selectedLayer={selectedLayer}
              />
              {analyzing && (
                <p className="mt-1.5 text-[11px] text-primary animate-pulse">
                  ABMIL 분석 중... (피처 로딩 + 추론)
                </p>
              )}
              {analyzeError && (
                <p className="mt-1.5 text-[11px] text-destructive">{analyzeError}</p>
              )}
              {!selectedSlide && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  <strong>슬라이드 열기</strong> 버튼으로 SVS를 선택하면 실제 WSI가 표시됩니다.
                </p>
              )}
            </CardContent>
          </Card>

          {/* 병리 보고서 */}
          <Card>
            <CardHeader className="py-2 px-4"><CardTitle className="text-sm">병리 보고서</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-2.5 px-4 pb-4">
              <div>
                <Label>소견</Label>
                <Textarea value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="현미경 소견을 기술하세요." className="min-h-20" />
              </div>
              <div>
                <Label>최종 진단</Label>
                <Textarea value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="최종 병리 진단을 입력하세요." className="min-h-14" />
              </div>
              <div>
                <Label>권고사항 (협진 회신용)</Label>
                <Textarea value={recommendation} onChange={(e) => setRecommendation(e.target.value)} placeholder="신장내과에 전달할 권고사항." className="min-h-14" />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!recommendation.trim() && (
                  <span className="mr-auto text-[11px] text-muted-foreground">권고사항을 입력해야 협진 회신을 보낼 수 있습니다.</span>
                )}
                <Button variant="outline" size="sm" onClick={saveDraft}>
                  <Save className="size-3.5" /> 임시 저장
                </Button>
                <Button variant="subtle" size="sm" onClick={saveDraft}>
                  <CheckCircle2 className="size-3.5" /> 판독 완료
                </Button>
                <Button size="sm" onClick={sendReply} disabled={!findings.trim() || !diagnosis.trim() || !recommendation.trim()}>
                  <Reply className="size-3.5" /> 협진 회신
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 우: AI 분석 결과 — sticky */}
        <div className="sticky top-0 self-start">
          <Card>
            <CardHeader className="flex-row items-center justify-between py-2 px-4">
              <CardTitle className="text-sm">AI 분석 결과</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setPickerOpen(true)}>
                <Cpu className="size-3.5" />
                {selectedSlide ? "재선택" : "선택"}
              </Button>
            </CardHeader>
            <CardContent className="px-3 pb-3">
              {analyzing ? (
                <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
                  <div className="size-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
                  <p>ABMIL 분석 중...</p>
                  <p className="text-[11px]">{selectedSlide?.stain === "HE" ? "phikon-v2" : "Hibou-L"} 추론 실행 중</p>
                </div>
              ) : result ? (
                <VunoResultPanel result={result} analyzed={analyzed} />
              ) : (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <Cpu className="size-8 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">슬라이드를 선택하면<br/>ABMIL 분석이 자동 실행됩니다</p>
                  <Button size="sm" onClick={() => setPickerOpen(true)}>
                    <FolderOpen className="size-3.5" /> 슬라이드 선택 · 분석 시작
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
