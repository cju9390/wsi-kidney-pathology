import { useEffect, useRef, useState } from "react";
import OpenSeadragon from "openseadragon";
import { Plus, Minus, Home, Layers, Eye, EyeOff } from "lucide-react";
import type { AttnOverlay, QuantMetric } from "@/types";

const API = `http://${window.location.hostname}:8001`;

type AnnotPoint = { x: number; y: number };
type Annotation  = { type: "pen" | "region" | "ruler"; pts: AnnotPoint[]; color: string };

interface WSIViewerProps {
  stain:          "HE" | "MT";
  slideId:        string | null;
  attnOverlays?:  readonly AttnOverlay[];
  metrics?:       readonly QuantMetric[];
  tool?:          string;
  drawColor?:     string;
  selectedLayer?: string | null;
}

function drawAttnCircle(
  ctx: CanvasRenderingContext2D,
  pt: { x: number; y: number },
  R: number,
  w: number,
  rgb: string,
) {
  const strokeAlpha = 0.35 + w * 0.55;
  const strokeWidth = 1.5  + w * 1.0;
  const dash        = w >= 0.75 ? [] : w >= 0.45 ? [6, 3] : [10, 6];

  ctx.save();
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, R, 0, 2 * Math.PI);
  ctx.fillStyle = `rgba(${rgb},${0.04 + w * 0.12})`;
  ctx.fill();
  ctx.setLineDash(dash);
  ctx.lineWidth   = strokeWidth;
  ctx.strokeStyle = `rgba(${rgb},${strokeAlpha})`;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

const TARGET_LABEL: Record<string, string> = {
  fibrosisRatio: "간질 섬유화",
  atrophyRatio:  "세뇨관 위축",
  tubularInjury: "세뇨관 손상",
  inflammation:  "간질 염증",
  artHyalinosis: "소동맥 유리화",
};

const LAYER_COLORS: Record<string, string> = {
  fibrosisRatio: "96,165,250",
  atrophyRatio:  "251,191,36",
  tubularInjury: "248,113,113",
  inflammation:  "74,222,128",
  artHyalinosis: "196,181,253",
};
const GLOBAL_COLOR = "251,191,36";

function buildTooltipHtml(
  o: { weight: number; contrib?: Record<string, number> },
  metrics: readonly QuantMetric[],
  selectedLayer: string | null,
): string {
  const pct = Math.round(o.weight * 100);

  let rows = "";
  if (o.contrib && Object.keys(o.contrib).length > 0) {
    let sorted = Object.entries(o.contrib).sort(([, a], [, b]) => b - a);
    if (selectedLayer) {
      const idx = sorted.findIndex(([k]) => k === selectedLayer);
      if (idx > 0) { const [sel] = sorted.splice(idx, 1); sorted.unshift(sel); }
    }
    sorted = sorted.slice(0, 3);
    const metricMap = Object.fromEntries(metrics.map((m) => [m.key, m]));
    rows = sorted.map(([key, c]) => {
      const m      = metricMap[key];
      const label  = TARGET_LABEL[key] ?? key;
      const valStr = m ? `${m.value}${m.unit}` : "";
      const barW   = Math.round(c * 100);
      const isSel  = selectedLayer === key;
      const rgb    = LAYER_COLORS[key] ?? GLOBAL_COLOR;
      const barColor = isSel
        ? `rgba(${rgb},0.9)`
        : c >= 0.7 ? "rgba(255,255,255,0.75)" : c >= 0.4 ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.28)";
      return `
        <div style="margin-bottom:5px;${isSel ? `border-left:2px solid rgba(${rgb},0.7);padding-left:5px;margin-left:-5px;` : ""}">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">
            <span style="color:rgba(255,255,255,${isSel ? 1.0 : 0.70});">${label}</span>
            <span style="color:rgba(255,255,255,0.75);font-weight:600;">${valStr}</span>
          </div>
          <div style="height:4px;background:rgba(255,255,255,0.12);border-radius:2px;">
            <div style="height:4px;width:${barW}%;background:${barColor};border-radius:2px;"></div>
          </div>
        </div>`;
    }).join("");
  } else {
    const sorted = [...metrics].sort((a, b) => {
      const an = a.key === "artHyalinosis" ? (a.value ?? 0) / 3 : (a.value ?? 0) / 100;
      const bn = b.key === "artHyalinosis" ? (b.value ?? 0) / 3 : (b.value ?? 0) / 100;
      return bn - an;
    }).slice(0, 3);
    rows = sorted.map((m) => {
      const norm = m.key === "artHyalinosis" ? (m.value ?? 0) / 3 : (m.value ?? 0) / 100;
      const barW = Math.round(norm * 100);
      const rgb  = LAYER_COLORS[m.key] ?? GLOBAL_COLOR;
      return `
        <div style="margin-bottom:5px;">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">
            <span style="color:rgba(255,255,255,0.85);">${m.label}</span>
            <span style="color:rgba(255,255,255,0.75);font-weight:600;">${m.value}${m.unit}</span>
          </div>
          <div style="height:4px;background:rgba(255,255,255,0.12);border-radius:2px;">
            <div style="height:4px;width:${barW}%;background:rgba(${rgb},0.8);border-radius:2px;"></div>
          </div>
        </div>`;
    }).join("");
  }

  const titleText  = o.weight >= 0.75 ? "고주목 병변 구역" : o.weight >= 0.45 ? "중간 주목 구역" : "보조 참조 구역";
  const titleAlpha = o.weight >= 0.75 ? 1.0 : o.weight >= 0.45 ? 0.82 : 0.65;
  const subLabel   = selectedLayer
    ? `<span style="color:rgba(${LAYER_COLORS[selectedLayer] ?? GLOBAL_COLOR},0.9);font-weight:600;">${TARGET_LABEL[selectedLayer] ?? selectedLayer}</span> 기여도`
    : "지표별 기여도";
  return `
    <div style="font-size:11px;font-weight:600;color:rgba(255,255,255,${titleAlpha});margin-bottom:6px;letter-spacing:0.01em;">${titleText}</div>
    <div style="font-size:10px;color:rgba(255,255,255,0.45);margin-bottom:7px;">${subLabel}</div>
    ${rows}
    <div style="font-size:10px;color:rgba(255,255,255,0.35);border-top:1px solid rgba(255,255,255,0.08);padding-top:5px;margin-top:2px;">
      AI 주목도 <span style="color:rgba(255,255,255,0.85);font-weight:600;">${pct}%</span>
    </div>
  `;
}

export function WSIViewer({
  stain, slideId, attnOverlays = [], metrics = [], tool = "pointer", drawColor = "#f97316", selectedLayer = null,
}: WSIViewerProps) {
  const containerRef   = useRef<HTMLDivElement>(null);
  const viewerRef      = useRef<OpenSeadragon.Viewer | null>(null);
  const annotationsRef = useRef<Annotation[]>([]);
  const [zoom, setZoom]               = useState(1);
  const [error, setError]             = useState<string | null>(null);
  const [loading, setLoading]         = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);

  // ── OSD 초기화 ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || !slideId) return;
    viewerRef.current?.destroy();
    viewerRef.current = null;
    setError(null);
    setLoading(true);

    const viewer = OpenSeadragon({
      element:               containerRef.current,
      tileSources:           `${API}/dzi/${stain}/${slideId}`,
      showNavigator:         true,
      navigatorPosition:     "TOP_RIGHT",
      navigatorSizeRatio:    0.18,
      showNavigationControl: false,
      gestureSettingsMouse:  { clickToZoom: false, dblClickToZoom: true, scrollToZoom: true },
      minZoomImageRatio:     0.4,
      maxZoomPixelRatio:     8,
      visibilityRatio:       0.3,
      animationTime:         0.4,
      blendTime:             0.1,
      constrainDuringPan:    false,
      defaultZoomLevel:      0,
    });

    viewer.addHandler("open", () => {
      setLoading(false);
      setZoom(Math.round(viewer.viewport.getZoom() * 100));
    });
    viewer.addHandler("open-failed", () => {
      setLoading(false);
      setError("SVS 파일 없음 — 피처(.pt) 기반 분석은 정상 동작합니다");
      viewer.destroy();
    });
    viewer.addHandler("zoom", () => {
      const z = viewer.viewport?.getZoom();
      if (z) setZoom(Math.round(z * 100));
    });

    viewerRef.current = viewer;
    return () => { viewer.destroy(); viewerRef.current = null; };
  }, [stain, slideId]);

  // 슬라이드 변경 시 어노테이션 초기화
  useEffect(() => { annotationsRef.current = []; }, [slideId]);

  // ── AI 주목 영역 오버레이 (canvas, pointer-events:none) ────────────────────
  useEffect(() => {
    const viewerOrNull = viewerRef.current;
    if (!viewerOrNull || !showHeatmap || attnOverlays.length === 0) return;
    const viewer: OpenSeadragon.Viewer = viewerOrNull;
    const container = containerRef.current;
    if (!container) return;

    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;top:0;left:0;pointer-events:none;z-index:5;";
    canvas.width  = container.clientWidth;
    canvas.height = container.clientHeight;
    container.appendChild(canvas);
    const ctx = canvas.getContext("2d")!;

    const tooltip = document.createElement("div");
    tooltip.style.cssText = [
      "position:absolute;z-index:999;",
      "background:rgba(10,12,18,0.94);border:1px solid rgba(255,255,255,0.18);",
      "border-radius:8px;padding:8px 11px;pointer-events:none;display:none;",
      "max-width:210px;box-shadow:0 4px 20px rgba(0,0,0,0.7);backdrop-filter:blur(4px);",
    ].join("");
    container.appendChild(tooltip);

    function getPxR(o: AttnOverlay): number {
      if (!viewer.viewport) return 7;
      return Math.max(7, viewer.viewport.deltaPixelsFromPointsNoRotate(
        new OpenSeadragon.Point(o.r * 0.5, 0),
      ).x);
    }

    function draw() {
      if (!viewer.viewport) return;
      const w = container!.clientWidth;
      const h = container!.clientHeight;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      attnOverlays.forEach((o) => {
        const weight = (selectedLayer && o.contrib) ? (o.contrib[selectedLayer] ?? 0) : o.weight;
        if (weight < 0.05) return;
        const rgb = selectedLayer ? (LAYER_COLORS[selectedLayer] ?? GLOBAL_COLOR) : GLOBAL_COLOR;
        const pt  = viewer.viewport.viewportToViewerElementCoordinates(
          new OpenSeadragon.Point(o.cx, o.cy),
        );
        drawAttnCircle(ctx, pt, getPxR(o), weight, rgb);
      });
    }

    function onMove(e: MouseEvent) {
      if (!viewer.viewport) return;
      const rect = container!.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let hit: AttnOverlay | null = null;
      for (const o of attnOverlays) {
        const pt = viewer.viewport.viewportToViewerElementCoordinates(
          new OpenSeadragon.Point(o.cx, o.cy),
        );
        if (Math.hypot(mx - pt.x, my - pt.y) <= getPxR(o)) { hit = o; break; }
      }
      if (hit) {
        tooltip.innerHTML = buildTooltipHtml(hit, metrics, selectedLayer);
        tooltip.style.left    = `${mx + 12}px`;
        tooltip.style.top     = `${my - 10}px`;
        tooltip.style.display = "block";
      } else {
        tooltip.style.display = "none";
      }
    }
    const onLeave = () => { tooltip.style.display = "none"; };

    container.addEventListener("mousemove",  onMove);
    container.addEventListener("mouseleave", onLeave);
    viewer.addHandler("viewport-change", draw);
    viewer.addHandler("resize",          draw);

    if (viewer.isOpen()) draw();
    else viewer.addOnceHandler("open", draw);

    return () => {
      container.removeEventListener("mousemove",  onMove);
      container.removeEventListener("mouseleave", onLeave);
      viewer.removeHandler("viewport-change", draw);
      viewer.removeHandler("resize",          draw);
      canvas.remove();
      tooltip.remove();
    };
  }, [attnOverlays, showHeatmap, metrics, selectedLayer]);

  // ── 드로잉 도구 (pen / region / ruler / eraser) ───────────────────────────
  useEffect(() => {
    const viewerOrNull = viewerRef.current;
    const container = containerRef.current;
    if (!viewerOrNull || !container) return;
    const viewer: OpenSeadragon.Viewer = viewerOrNull;

    const isDrawTool = tool !== "pointer";
    viewer.setMouseNavEnabled(!isDrawTool);
    if (!isDrawTool || !slideId) return;

    const isEraser = tool === "eraser";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:absolute;top:0;left:0;pointer-events:auto;z-index:6;cursor:${isEraser ? "cell" : "crosshair"};`;
    canvas.width  = container.clientWidth;
    canvas.height = container.clientHeight;
    container.appendChild(canvas);
    const ctx = canvas.getContext("2d")!;

    let drawing = false;
    let current: Annotation | null = null;

    function toVP(e: MouseEvent): AnnotPoint {
      const rect = container!.getBoundingClientRect();
      const p = viewer.viewport.viewerElementToViewportCoordinates(
        new OpenSeadragon.Point(e.clientX - rect.left, e.clientY - rect.top),
      );
      return { x: p.x, y: p.y };
    }
    function toSC(p: AnnotPoint) {
      const s = viewer.viewport.viewportToViewerElementCoordinates(new OpenSeadragon.Point(p.x, p.y));
      return { x: s.x, y: s.y };
    }

    function annCenter(ann: Annotation) {
      if (ann.pts.length === 0) return { x: 0, y: 0 };
      if (ann.pts.length === 1) return ann.pts[0];
      if (ann.type === "pen") {
        const sx = ann.pts.reduce((a, p) => a + p.x, 0) / ann.pts.length;
        const sy = ann.pts.reduce((a, p) => a + p.y, 0) / ann.pts.length;
        return { x: sx, y: sy };
      }
      return { x: (ann.pts[0].x + ann.pts[1].x) / 2, y: (ann.pts[0].y + ann.pts[1].y) / 2 };
    }

    function redraw() {
      if (!viewer.viewport) return;
      const w = container!.clientWidth; const h = container!.clientHeight;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);

      [...annotationsRef.current, ...(current ? [current] : [])].forEach((ann) => {
        ctx.save();
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.lineWidth = 2; ctx.strokeStyle = ann.color; ctx.fillStyle = ann.color;

        if (ann.type === "pen" && ann.pts.length > 1) {
          ctx.beginPath();
          const s0 = toSC(ann.pts[0]); ctx.moveTo(s0.x, s0.y);
          ann.pts.slice(1).forEach((p) => { const s = toSC(p); ctx.lineTo(s.x, s.y); });
          ctx.stroke();

        } else if (ann.type === "region" && ann.pts.length >= 2) {
          const s = toSC(ann.pts[0]); const e = toSC(ann.pts[1]);
          ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
          ctx.globalAlpha = 0.12; ctx.fillRect(s.x, s.y, e.x - s.x, e.y - s.y); ctx.globalAlpha = 1;

        } else if (ann.type === "ruler" && ann.pts.length >= 2) {
          const s = toSC(ann.pts[0]); const e = toSC(ann.pts[1]);
          ctx.setLineDash([6, 3]);
          ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke();
          ctx.setLineDash([]);
          [s, e].forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI); ctx.fill(); });
          const dx = ann.pts[1].x - ann.pts[0].x; const dy = ann.pts[1].y - ann.pts[0].y;
          const imgW = viewer.world.getItemAt(0)?.getContentSize().x ?? 1;
          const distPx = Math.round(Math.sqrt(dx * dx + dy * dy) * imgW);
          const label = `${distPx}px`;
          const mx = (s.x + e.x) / 2; const my = (s.y + e.y) / 2 - 10;
          ctx.font = "bold 11px sans-serif";
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = "rgba(0,0,0,0.75)";
          ctx.fillRect(mx - tw / 2 - 4, my - 9, tw + 8, 16);
          ctx.fillStyle = ann.color; ctx.textAlign = "center";
          ctx.fillText(label, mx, my + 2); ctx.textAlign = "start";
        }
        ctx.restore();
      });
    }

    function onDown(e: MouseEvent) {
      if (e.button !== 0) return;
      if (isEraser) {
        if (!viewer.viewport) return;
        const rect = container!.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const THRESHOLD = 30;
        let minDist = Infinity;
        let minIdx  = -1;
        annotationsRef.current.forEach((ann, i) => {
          const c  = annCenter(ann);
          const sc = toSC(c);
          const d  = Math.hypot(mx - sc.x, my - sc.y);
          if (d < minDist) { minDist = d; minIdx = i; }
        });
        if (minIdx >= 0 && minDist <= THRESHOLD) {
          annotationsRef.current.splice(minIdx, 1);
          redraw();
        }
        return;
      }
      drawing = true;
      current = { type: tool as Annotation["type"], pts: [toVP(e)], color: drawColor };
    }
    function onMove(e: MouseEvent) {
      if (!drawing || !current) return;
      const vp = toVP(e);
      if (current.type === "pen") current.pts.push(vp);
      else if (current.pts.length < 2) current.pts.push(vp);
      else current.pts[1] = vp;
      redraw();
    }
    function onUp() {
      if (!drawing || !current) return;
      drawing = false;
      if (current.pts.length >= 2) annotationsRef.current.push(current);
      current = null;
      redraw();
    }
    function onWheel(e: WheelEvent) {
      e.preventDefault(); e.stopPropagation();
      if (!viewer.viewport) return;
      const rect = container!.getBoundingClientRect();
      const refPt = viewer.viewport.viewerElementToViewportCoordinates(
        new OpenSeadragon.Point(e.clientX - rect.left, e.clientY - rect.top),
      );
      viewer.viewport.zoomBy(e.deltaY < 0 ? 1.3 : 1 / 1.3, refPt, true);
    }

    canvas.addEventListener("mousedown", onDown);
    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("mouseup",   onUp);
    canvas.addEventListener("wheel",     onWheel, { passive: false });
    viewer.addHandler("viewport-change", redraw);

    if (viewer.isOpen()) redraw();
    else viewer.addOnceHandler("open", redraw);

    return () => {
      canvas.removeEventListener("mousedown", onDown);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("mouseup",   onUp);
      canvas.removeEventListener("wheel",     onWheel);
      viewer.removeHandler("viewport-change", redraw);
      canvas.remove();
      if (viewerRef.current) viewerRef.current.setMouseNavEnabled(true);
    };
  }, [tool, slideId, stain, drawColor]);

  const STAIN_LABEL: Record<string, string> = { HE: "H&E", MT: "Masson Trichrome" };
  const attnRgb   = selectedLayer ? (LAYER_COLORS[selectedLayer] ?? GLOBAL_COLOR) : GLOBAL_COLOR;
  const attnLabel = selectedLayer ? (TARGET_LABEL[selectedLayer] ?? selectedLayer) : "전체 주목도";

  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-[#15100d]" style={{ height: "calc(100vh - 340px)", minHeight: 460 }}>
      {!slideId && (
        <div className="flex h-full items-center justify-center text-white/40">
          <div className="text-center">
            <Layers className="mx-auto mb-2 size-10 opacity-40" />
            <p className="text-sm">슬라이드를 선택하면 WSI가 표시됩니다</p>
          </div>
        </div>
      )}

      {slideId && loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#15100d]">
          <div className="text-center text-white/60">
            <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
            <p className="text-xs">타일 로딩 중...</p>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#15100d]">
          <div className="text-center text-white/50">
            <Layers className="mx-auto mb-2 size-8 opacity-40" />
            <p className="text-sm">{error}</p>
          </div>
        </div>
      )}

      <div ref={containerRef} className="h-full w-full" />

      {slideId && !error && (
        <div className="pointer-events-none absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 text-[11px] font-medium text-white/85">
          {zoom}% · {STAIN_LABEL[stain] ?? stain}
          {tool !== "pointer" && (
            <span className="ml-1 rounded bg-white/10 px-1 text-[10px] text-white/60">
              {{ pen: "펜", region: "영역", ruler: "측정", eraser: "지우기" }[tool] ?? tool}
            </span>
          )}
        </div>
      )}

      {slideId && !error && attnOverlays.length > 0 && (
        <button
          onClick={() => setShowHeatmap((v) => !v)}
          className="absolute left-2 top-9 z-10 flex items-center gap-1 rounded-md bg-black/55 px-2 py-1 text-[10px] text-white/80 hover:bg-black/70"
        >
          {showHeatmap ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
          AI 주목 영역 {showHeatmap ? "ON" : "OFF"}
        </button>
      )}

      {slideId && !error && attnOverlays.length > 0 && showHeatmap && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-2 rounded-md bg-black/55 px-2 py-1 text-[10px] text-white/70">
          <span className="flex items-center gap-1">
            <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
              <circle cx="7" cy="7" r="5.5" fill={`rgba(${attnRgb},0.06)`}
                stroke={`rgba(${attnRgb},0.40)`} strokeWidth="1.5" strokeDasharray="10 6" />
            </svg>
            낮음
          </span>
          <span className="flex items-center gap-1">
            <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
              <circle cx="7" cy="7" r="5.5" fill={`rgba(${attnRgb},0.09)`}
                stroke={`rgba(${attnRgb},0.65)`} strokeWidth="2" strokeDasharray="6 3" />
            </svg>
            중간
          </span>
          <span className="flex items-center gap-1">
            <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
              <circle cx="7" cy="7" r="5.5" fill={`rgba(${attnRgb},0.12)`}
                stroke={`rgba(${attnRgb},0.90)`} strokeWidth="2.5" />
            </svg>
            높음
          </span>
          <span className="text-white/40">·</span>
          <span style={{ color: `rgba(${attnRgb},0.90)` }}>{attnLabel}</span>
          <span className="text-white/35">({attnOverlays.length}패치)</span>
        </div>
      )}

      <div className="absolute right-[148px] top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1 rounded-full bg-black/45 p-1.5">
        <button onClick={() => viewerRef.current?.viewport.zoomBy(2, undefined, true)}
          className="flex size-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <Plus className="size-4" />
        </button>
        <button onClick={() => viewerRef.current?.viewport.goHome(true)}
          className="flex size-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <Home className="size-3.5" />
        </button>
        <button onClick={() => viewerRef.current?.viewport.zoomBy(0.5, undefined, true)}
          className="flex size-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <Minus className="size-4" />
        </button>
      </div>
    </div>
  );
}
