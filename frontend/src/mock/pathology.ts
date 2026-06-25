import type { PathologyResult } from "@/types";

function heLayers() {
  return [
    { key: "fibrosisRatio",  label: "간질 섬유화",    color: "rgba(37,99,235,0.45)",  count: null, visible: true  },
    { key: "atrophyRatio",   label: "세뇨관 위축",    color: "rgba(245,158,11,0.45)", count: null, visible: true  },
    { key: "tubularInjury",  label: "세뇨관 손상",    color: "rgba(239,68,68,0.45)",  count: null, visible: true  },
    { key: "inflammation",   label: "간질 염증",      color: "rgba(34,197,94,0.4)",   count: null, visible: false },
    { key: "artHyalinosis",  label: "소동맥 유리화",  color: "rgba(168,85,247,0.4)",  count: null, visible: false },
  ];
}

function triLayers() {
  return [
    { key: "fibrosisRatio",  label: "간질 섬유화 (Collagen)", color: "rgba(37,99,235,0.45)",  count: null, visible: true  },
    { key: "atrophyRatio",   label: "세뇨관 위축",             color: "rgba(245,158,11,0.45)", count: null, visible: true  },
    { key: "artHyalinosis",  label: "소동맥 유리화",           color: "rgba(168,85,247,0.4)",  count: null, visible: false },
  ];
}

export const mockPathologyResults: PathologyResult[] = [
  {
    consultId: "c-003",
    stain: "HE",
    imageUrl: null,
    layers: heLayers(),
    metrics: [
      { key: "fibrosisRatio", label: "간질 섬유화",   value: 18.5, unit: "%" },
      { key: "atrophyRatio",  label: "세뇨관 위축",   value: 12.0, unit: "%" },
      { key: "tubularInjury", label: "세뇨관 손상",   value: 15.3, unit: "%" },
      { key: "inflammation",  label: "간질 염증",     value: 11.2, unit: "%" },
      { key: "artHyalinosis", label: "소동맥 유리화", value: 0.67, unit: "/3" },
    ],
    report: {
      findings: "간질 섬유화 18.5%, 세뇨관 위축 12.0%. 세뇨관 손상 15.3%, 간질 염증 11.2%. 소동맥 유리화 0.67/3.",
      diagnosis: "ABMIL 자동 판독 — 병리과 검토 필요",
      status: "draft",
      updatedAt: null,
    },
  },
  {
    consultId: "c-002",
    stain: "TRI",
    imageUrl: null,
    layers: triLayers(),
    metrics: [
      { key: "fibrosisRatio", label: "간질 섬유화",   value: 24.1, unit: "%" },
      { key: "atrophyRatio",  label: "세뇨관 위축",   value: 21.8, unit: "%" },
      { key: "artHyalinosis", label: "소동맥 유리화", value: 1.0,  unit: "/3" },
    ],
    report: { findings: "", diagnosis: "", status: "draft", updatedAt: null },
  },
  {
    consultId: "c-001",
    stain: "HE",
    imageUrl: null,
    layers: heLayers(),
    metrics: [
      { key: "fibrosisRatio", label: "간질 섬유화",   value: null, unit: "%" },
      { key: "atrophyRatio",  label: "세뇨관 위축",   value: null, unit: "%" },
      { key: "tubularInjury", label: "세뇨관 손상",   value: null, unit: "%" },
      { key: "inflammation",  label: "간질 염증",     value: null, unit: "%" },
      { key: "artHyalinosis", label: "소동맥 유리화", value: null, unit: "/3" },
    ],
    report: { findings: "", diagnosis: "", status: "draft", updatedAt: null },
  },
];
