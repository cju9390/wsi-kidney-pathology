import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { fetchModelAnalysis, type ModelAnalysisResult } from '../../services/analysisService';
import { cn } from '@/lib/cn';

type StainTab = 'he' | 'mt';

const STAIN_LABEL: Record<StainTab, string> = {
  he: 'H&E (phikon-v2)',
  mt: 'MT (Hibou-L)',
};

const TONE_MAP = (r: number) => {
  if (r >= 0.70) return 'text-green-600';
  if (r >= 0.50) return 'text-blue-600';
  if (r >= 0.30) return 'text-amber-600';
  return 'text-destructive';
};

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function ModelAnalysisDialog({ open, onClose }: Props) {
  const [tab, setTab]         = useState<StainTab>('he');
  const [data, setData]       = useState<Record<StainTab, ModelAnalysisResult | null>>({ he: null, mt: null });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || data[tab]) return;
    setLoading(true);
    setError(null);
    fetchModelAnalysis(tab)
      .then((r) => {
        setData((prev) => ({ ...prev, [tab]: r }));
        setActiveKey(r.stats[0]?.key ?? null);
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [open, tab]);

  useEffect(() => {
    if (data[tab] && !activeKey) setActiveKey(data[tab]!.stats[0]?.key ?? null);
  }, [tab, data]);

  const cur = data[tab];
  const activeStat = cur?.stats.find((s) => s.key === activeKey);
  const scatterPoints = activeKey ? (cur?.scatter[activeKey] ?? []) : [];

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-3xl w-full max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>AI 모델 성능 분석</DialogTitle>
        </DialogHeader>

        {/* 탭 */}
        <div className="flex gap-1 border-b border-border pb-0">
          {(['he', 'mt'] as StainTab[]).map((t) => (
            <button
              key={t}
              onClick={() => { setTab(t); setActiveKey(null); }}
              className={cn(
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                tab === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {STAIN_LABEL[t]}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
            <div className="size-5 animate-spin rounded-full border-2 border-muted border-t-primary mr-2" />
            로딩 중...
          </div>
        )}
        {error && (
          <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
        )}

        {!loading && cur && (
          <div className="grid grid-cols-[200px_1fr] gap-5">
            {/* 좌: 지표 목록 */}
            <div className="flex flex-col gap-1">
              <p className="mb-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                평가 지표 (n={cur.n_slides})
              </p>
              {cur.stats.map((s) => (
                <button
                  key={s.key}
                  onClick={() => setActiveKey(s.key)}
                  className={cn(
                    'rounded-md px-3 py-2.5 text-left transition-colors',
                    activeKey === s.key ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/60',
                  )}
                >
                  <p className="text-[11px] font-medium text-foreground">{s.label}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px]">
                    <span className="text-muted-foreground">MAE {s.mae}{s.unit}</span>
                    <span className={cn('font-semibold', TONE_MAP(s.r))}>R={s.r.toFixed(3)}</span>
                  </div>
                  {/* R 바 */}
                  <div className="mt-1 h-1 w-full rounded-full bg-muted">
                    <div
                      className={cn('h-1 rounded-full', s.r >= 0.70 ? 'bg-green-500' : s.r >= 0.50 ? 'bg-blue-500' : s.r >= 0.30 ? 'bg-amber-500' : 'bg-destructive')}
                      style={{ width: `${Math.max(0, s.r * 100)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>

            {/* 우: 산점도 */}
            <div>
              {activeStat && (
                <>
                  <p className="mb-1 text-sm font-semibold text-foreground">
                    {activeStat.label} — 예측 vs 실제
                    <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                      MAE {activeStat.mae}{activeStat.unit} · R={activeStat.r.toFixed(3)}
                    </span>
                  </p>
                  <ResponsiveContainer width="100%" height={300}>
                    <ScatterChart margin={{ top: 8, right: 16, bottom: 24, left: 16 }}>
                      <XAxis
                        dataKey="actual" type="number" name="실제값"
                        label={{ value: `실제 (${activeStat.unit})`, position: 'insideBottom', offset: -12, fontSize: 11 }}
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis
                        dataKey="pred" type="number" name="예측값"
                        label={{ value: `예측 (${activeStat.unit})`, angle: -90, position: 'insideLeft', offset: 10, fontSize: 11 }}
                        tick={{ fontSize: 10 }}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        formatter={(v, name) => [`${Number(v).toFixed(1)}${activeStat.unit}`, name === 'pred' ? '예측' : '실제']}
                      />
                      <ReferenceLine
                        segment={[
                          { x: Math.min(...scatterPoints.map(p => p.actual)), y: Math.min(...scatterPoints.map(p => p.actual)) },
                          { x: Math.max(...scatterPoints.map(p => p.actual)), y: Math.max(...scatterPoints.map(p => p.actual)) },
                        ]}
                        stroke="#94a3b8" strokeDasharray="4 2" strokeWidth={1}
                      />
                      <Scatter data={scatterPoints} fill="#3b82f6" opacity={0.6} r={3} />
                    </ScatterChart>
                  </ResponsiveContainer>
                  <p className="text-center text-[10px] text-muted-foreground">
                    점선: 완벽한 예측 기준선 (y=x)
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
