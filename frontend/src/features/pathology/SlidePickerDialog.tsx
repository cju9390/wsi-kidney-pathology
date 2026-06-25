import { useEffect, useRef, useState } from "react";
import { Search, CheckCircle2, AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pathologyService, type SlideInfo } from "@/services/pathologyService";

const API_BASE = `http://${window.location.hostname}:8001`;

type StainTab = "HE" | "MT";

interface Props {
  open:     boolean;
  onClose:  () => void;
  /** 슬라이드 + stain 선택 완료 콜백 */
  onSelect: (slideId: string, stain: StainTab) => void;
}

/** 슬라이드 ID에서 사람이 읽기 쉬운 라벨 추출 (S-XXXX-XXXXXX 부분) */
function shortId(slide_id: string): string {
  const m = slide_id.match(/S-\d{4}-\d{6}/);
  return m ? m[0] : slide_id.slice(0, 20);
}

function ThumbnailImg({ stain, slideId }: { stain: StainTab; slideId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [ok, setOk] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { rootMargin: "100px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div ref={ref} className="h-full w-full">
      {!visible ? (
        <div className="h-full w-full animate-pulse bg-muted/40" />
      ) : !ok ? (
        <div className="flex h-full w-full items-center justify-center bg-muted/40 text-[10px] text-muted-foreground">
          SVS 없음
        </div>
      ) : (
        <img
          src={`${API_BASE}/thumbnail/${stain}/${slideId}?size=200`}
          alt={slideId}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setOk(false)}
        />
      )}
    </div>
  );
}

export function SlidePickerDialog({ open, onClose, onSelect }: Props) {
  const [tab, setTab]           = useState<StainTab>("HE");
  const [slides, setSlides]     = useState<SlideInfo[]>([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [query, setQuery]       = useState("");
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    pathologyService
      .listSlides(tab)
      .then((r) => setSlides(r.slides))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [open, tab]);

  const filtered = slides.filter(
    (s) =>
      query === "" ||
      s.slide_id.toLowerCase().includes(query.toLowerCase()),
  );

  function handleSelect(slideId: string) {
    onSelect(slideId, tab);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[85vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle>슬라이드 선택</DialogTitle>
        </DialogHeader>

        {/* 탭 + 검색 */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-3">
          <div className="flex gap-1">
            {(["HE", "MT"] as StainTab[]).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setQuery(""); }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  tab === t
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-muted-foreground hover:bg-muted",
                )}
              >
                {t === "HE" ? "H&E (phikon-v2)" : "MT (Hibou-L)"}
              </button>
            ))}
          </div>
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="슬라이드 ID 검색..."
              className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {filtered.length} / {slides.length}개
          </span>
        </div>

        {/* 슬라이드 그리드 */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading && (
            <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
              목록 불러오는 중...
            </div>
          )}
          {error && (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-sm text-destructive">
              <AlertCircle className="size-5" />
              API 연결 실패 — uvicorn이 실행 중인지 확인하세요
              <span className="text-xs text-muted-foreground">{error}</span>
            </div>
          )}
          {!loading && !error && filtered.length === 0 && (
            <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
              검색 결과 없음
            </div>
          )}
          {!loading && !error && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filtered.map((s) => (
                  <button
                    key={s.slide_id}
                    onClick={() => handleSelect(s.slide_id)}
                    className="group relative overflow-hidden rounded-lg border border-border text-left transition-all hover:border-primary/60 hover:ring-2 hover:ring-primary/40"
                  >
                    {/* 썸네일 */}
                    <div className="h-28 w-full overflow-hidden bg-muted">
                      <ThumbnailImg stain={s.stain} slideId={s.slide_id} />
                    </div>
                    {/* 정보 */}
                    <div className="px-2 py-1.5">
                      <p className="truncate text-[11px] font-medium text-foreground">
                        {shortId(s.slide_id)}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1">
                        {s.has_svs ? (
                          <span className="flex items-center gap-0.5 text-[10px] text-green-600">
                            <CheckCircle2 className="size-3" /> SVS
                          </span>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">feat only</span>
                        )}
                      </div>
                    </div>
                  </button>
              ))}
            </div>
          )}
        </div>

        {/* 푸터 */}
        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <span className="text-xs text-muted-foreground">슬라이드를 클릭하면 즉시 분석이 시작됩니다</span>
          <Button variant="outline" size="sm" onClick={onClose}>
            취소
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
