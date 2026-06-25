import type { PathologyResult } from "@/types";
import { EmptyState } from "@/components/common/EmptyState";
import { cn } from "@/lib/cn";

function MetricBar({ label, value, suffix, pct, tone }: {
  label: string; value: string; suffix?: string; pct: number;
  tone: "red" | "green" | "amber" | "blue";
}) {
  const fill = { red: "bg-destructive", green: "bg-success", amber: "bg-warning", blue: "bg-primary" }[tone];
  return (
    <div className="mb-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="text-foreground">{label}</span>
        <span className="font-semibold text-foreground">
          {value}
          {suffix && <span className="ml-0.5 font-normal text-muted-foreground">{suffix}</span>}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", fill)} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
      </div>
    </div>
  );
}

function mv(result: PathologyResult, key: string): number | null {
  return result.metrics.find((m) => m.key === key)?.value ?? null;
}

/** H&E: phikon-v2 ABMIL 출력 (fibrosisRatio, atrophyRatio, tubularInjury, inflammation, artHyalinosis) */
function HEPanel({ result }: { result: PathologyResult }) {
  const fibrosis    = mv(result, "fibrosisRatio");
  const atrophy     = mv(result, "atrophyRatio");
  const tubular     = mv(result, "tubularInjury");
  const inflam      = mv(result, "inflammation");
  const hyalinosis  = mv(result, "artHyalinosis");

  if (fibrosis === null && atrophy === null) {
    return <EmptyState title="AI 분석 대기" description="슬라이드를 선택하면 분석 결과가 표시됩니다." />;
  }

  return (
    <>
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">섬유화 · IFTA</p>
        <MetricBar label="간질 섬유화" value={(fibrosis ?? 0).toFixed(1)} suffix="%" pct={fibrosis ?? 0} tone="red" />
        <MetricBar label="세뇨관 위축" value={(atrophy ?? 0).toFixed(1)} suffix="%" pct={atrophy ?? 0} tone="amber" />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">세뇨관 · 간질</p>
        <MetricBar label="세뇨관 손상" value={(tubular ?? 0).toFixed(1)} suffix="%" pct={tubular ?? 0} tone="amber" />
        <MetricBar label="간질 염증" value={(inflam ?? 0).toFixed(1)} suffix="%" pct={inflam ?? 0} tone="amber" />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">혈관</p>
        <MetricBar
          label="소동맥 유리화"
          value={(hyalinosis ?? 0).toFixed(2)}
          suffix="/3"
          pct={((hyalinosis ?? 0) / 3) * 100}
          tone="amber"
        />
      </div>
    </>
  );
}

/** MT (Masson Trichrome): Hibou-L ABMIL 출력 (fibrosisRatio, atrophyRatio, artHyalinosis) */
function MTPanel({ result }: { result: PathologyResult }) {
  const fibrosis    = mv(result, "fibrosisRatio");
  const atrophy     = mv(result, "atrophyRatio");
  const hyalinosis  = mv(result, "artHyalinosis");

  if (fibrosis === null && atrophy === null) {
    return <EmptyState title="AI 분석 대기" description="슬라이드를 선택하면 분석 결과가 표시됩니다." />;
  }

  return (
    <>
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">섬유화 · IFTA</p>
        <MetricBar label="간질 섬유화 ★" value={(fibrosis ?? 0).toFixed(1)} suffix="%" pct={fibrosis ?? 0} tone="red" />
        <MetricBar label="세뇨관 위축"   value={(atrophy ?? 0).toFixed(1)}  suffix="%" pct={atrophy ?? 0}  tone="amber" />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">혈관</p>
        <MetricBar
          label="소동맥 유리화"
          value={(hyalinosis ?? 0).toFixed(2)}
          suffix="/3"
          pct={((hyalinosis ?? 0) / 3) * 100}
          tone="amber"
        />
      </div>
    </>
  );
}

export function VunoResultPanel({ result, analyzed: _analyzed }: { result: PathologyResult; analyzed?: boolean }) {
  const isHE = result.stain === "HE";
  const isMT = result.stain === "MT" || result.stain === "TRI";

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">
          {isHE ? "phikon-v2 ABMIL" : isMT ? "Hibou-L ABMIL" : "ABMIL"}
        </span>
        {" · "}
        {isHE ? "H&E 염색" : isMT ? "Masson Trichrome" : result.stain}
      </div>

      {isHE  && <HEPanel result={result} />}
      {isMT  && <MTPanel result={result} />}
      {!isHE && !isMT && (
        <EmptyState title="지원하지 않는 염색" description="H&E 또는 MT 슬라이드를 사용하세요." />
      )}
    </div>
  );
}
