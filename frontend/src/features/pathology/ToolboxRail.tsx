import { MousePointer2, Pen, Square, Ruler, Eraser } from "lucide-react";
import type { DetectedLayer } from "@/types";
import { cn } from "@/lib/cn";

const TOOLS = [
  { key: "pointer", icon: MousePointer2, label: "선택 / 이동" },
  { key: "pen",     icon: Pen,           label: "자유 주석" },
  { key: "region",  icon: Square,        label: "영역 표시" },
  { key: "ruler",   icon: Ruler,         label: "거리 측정" },
  { key: "eraser",  icon: Eraser,        label: "지우기" },
] as const;

const HINT: Record<string, string> = {
  pen:    "슬라이드에 드래그해 주석을 그립니다",
  region: "드래그해 영역을 표시합니다",
  ruler:  "두 점을 잇는 거리를 측정합니다",
  eraser: "주석을 클릭하면 삭제됩니다",
};

const PRESET_COLORS = [
  "#f97316", "#06b6d4", "#a3e635", "#ef4444", "#8b5cf6", "#ffffff",
];

// WSIViewer의 LAYER_COLORS와 동일
const LAYER_DOT: Record<string, string> = {
  fibrosisRatio: "rgb(96,165,250)",
  atrophyRatio:  "rgb(251,191,36)",
  tubularInjury: "rgb(248,113,113)",
  inflammation:  "rgb(74,222,128)",
  artHyalinosis: "rgb(196,181,253)",
};

export function ToolboxRail({
  layers,
  selectedLayer,
  onLayerSelect,
  tool,
  onToolChange,
  drawColor,
  onColorChange,
}: {
  layers:        readonly DetectedLayer[];
  selectedLayer: string | null;
  onLayerSelect: (key: string | null) => void;
  tool:          string;
  onToolChange:  (t: string) => void;
  drawColor:     string;
  onColorChange: (c: string) => void;
}) {
  const showColorPicker = tool === "pen" || tool === "region" || tool === "ruler";

  return (
    <div className="flex flex-col gap-4">
      {/* 도구 버튼 */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Toolbox</p>
        <div className="flex flex-wrap gap-1.5">
          {TOOLS.map((t) => (
            <button
              key={t.key}
              onClick={() => onToolChange(t.key)}
              title={t.label}
              className={cn(
                "flex size-9 items-center justify-center rounded-md border transition-colors",
                tool === t.key
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              <t.icon className="size-4" />
            </button>
          ))}
        </div>
        {tool !== "pointer" && (
          <p className="mt-1.5 text-[10px] text-muted-foreground">{HINT[tool]}</p>
        )}
      </div>

      {/* 색상 피커 */}
      {showColorPicker && (
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">색상</p>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                title={c}
                onClick={() => onColorChange(c)}
                className={cn(
                  "size-6 rounded-full border-2 transition-transform hover:scale-110",
                  drawColor === c ? "border-white scale-110" : "border-transparent",
                )}
                style={{ background: c }}
              />
            ))}
            <label className="relative cursor-pointer" title="커스텀 색상">
              <input
                type="color"
                value={drawColor}
                onChange={(e) => onColorChange(e.target.value)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              />
              <div
                className={cn(
                  "size-6 rounded-full border-2 flex items-center justify-center text-[9px] font-bold",
                  PRESET_COLORS.includes(drawColor) ? "border-transparent" : "border-white scale-110",
                )}
                style={{ background: drawColor }}
              >
                {!PRESET_COLORS.includes(drawColor) && (
                  <span className="text-white drop-shadow">+</span>
                )}
              </div>
            </label>
          </div>
        </div>
      )}

      {/* AI 주목 타겟 선택 */}
      {layers.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">AI 주목 타겟</p>
          <div className="flex flex-col gap-1">
            {/* 전체 옵션 */}
            <button
              onClick={() => onLayerSelect(null)}
              className={cn(
                "flex items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors",
                selectedLayer === null
                  ? "border-amber-500/50 bg-amber-500/10"
                  : "border-border hover:bg-muted/50",
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: "rgb(251,191,36)" }} />
              <span className="flex-1 text-[11px] text-foreground">전체 주목도</span>
              {selectedLayer === null && <span className="size-1.5 shrink-0 rounded-full bg-amber-400" />}
            </button>

            {layers.map((l) => {
              const dotColor  = LAYER_DOT[l.key] ?? l.color;
              const isSelected = selectedLayer === l.key;
              return (
                <button
                  key={l.key}
                  onClick={() => onLayerSelect(l.key)}
                  className={cn(
                    "flex items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors",
                    isSelected
                      ? "border-primary/50 bg-primary/10"
                      : "border-border hover:bg-muted/50",
                  )}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: dotColor }} />
                  <span className="flex-1 text-[11px] text-foreground">{l.label}</span>
                  {isSelected && (
                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: dotColor }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
