import React from 'react';
import type { AnalysisData } from '../../types/analysis';

interface Props {
  data: AnalysisData;
}

const CELL = 48;
const LABEL_W = 72;
const PAD = 8;

export default function ConfusionMatrix({ data }: Props) {
  const { confusion, class_abbr } = data;
  const n = class_abbr.length;
  const rowTotals = confusion.map(row => row.reduce((s, v) => s + v, 0));
  const maxVal = Math.max(...confusion.flat());
  const svgW = LABEL_W + n * CELL + PAD;
  const svgH = LABEL_W + n * CELL + PAD;

  return (
    <div className="overflow-auto">
      <p className="text-xs text-gray-500 mb-1">행=실제(GT), 열=예측(Pred)</p>
      <svg width={svgW} height={svgH} style={{ fontFamily: 'sans-serif' }}>
        {/* 열 레이블 (상단) */}
        {class_abbr.map((abbr, j) => (
          <text
            key={`col-${j}`}
            x={LABEL_W + j * CELL + CELL / 2}
            y={LABEL_W - 6}
            textAnchor="middle"
            fontSize={10}
            fill="#374151"
          >
            {abbr}
          </text>
        ))}
        {/* 행 레이블 (좌측) + 셀 */}
        {confusion.map((row, i) => (
          <g key={`row-${i}`}>
            <text
              x={LABEL_W - 4}
              y={LABEL_W + i * CELL + CELL / 2 + 4}
              textAnchor="end"
              fontSize={10}
              fill="#374151"
            >
              {class_abbr[i]}
            </text>
            {row.map((val, j) => {
              const isDiag = i === j;
              const intensity = maxVal > 0 ? val / maxVal : 0;
              const bg = isDiag
                ? `rgba(34,197,94,${0.15 + intensity * 0.7})`
                : val > 0
                  ? `rgba(239,68,68,${0.08 + intensity * 0.6})`
                  : '#f9fafb';
              const pct = rowTotals[i] > 0 ? Math.round((val / rowTotals[i]) * 100) : 0;
              return (
                <g key={`cell-${i}-${j}`}>
                  <rect
                    x={LABEL_W + j * CELL}
                    y={LABEL_W + i * CELL}
                    width={CELL - 1}
                    height={CELL - 1}
                    fill={bg}
                    rx={2}
                  />
                  <text
                    x={LABEL_W + j * CELL + CELL / 2}
                    y={LABEL_W + i * CELL + CELL / 2 - 4}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={isDiag ? 'bold' : 'normal'}
                    fill="#111827"
                  >
                    {val}
                  </text>
                  {rowTotals[i] > 0 && (
                    <text
                      x={LABEL_W + j * CELL + CELL / 2}
                      y={LABEL_W + i * CELL + CELL / 2 + 10}
                      textAnchor="middle"
                      fontSize={9}
                      fill="#6b7280"
                    >
                      {pct}%
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
        {/* 축 제목 */}
        <text
          x={svgW / 2}
          y={svgH - 2}
          textAnchor="middle"
          fontSize={10}
          fill="#6b7280"
        >
          Predicted →
        </text>
        <text
          x={8}
          y={svgH / 2}
          textAnchor="middle"
          fontSize={10}
          fill="#6b7280"
          transform={`rotate(-90, 8, ${svgH / 2})`}
        >
          Ground Truth ↓
        </text>
      </svg>
    </div>
  );
}
