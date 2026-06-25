"""
WSI Pathology API v2 — phikon-v2 (H&E) + Hibou-L (MT) ABMIL 회귀 모델.

엔드포인트:
  GET  /health                               — 헬스체크
  GET  /slides?stain=HE                      — 슬라이드 목록
  GET  /thumbnail/{stain}/{slide_id}         — WSI 썸네일 JPEG
  GET  /dzi/{stain}/{slide_id}               — DeepZoom XML descriptor
  GET  /tiles/{stain}/{slide_id}/{level}/{col}_{row}.jpeg — DeepZoom 타일
  POST /analyze                               — ABMIL 추론 → PathologyResult JSON
  GET  /result/{stain}/{slide_id}            — 캐시된 결과 조회
"""
import sys, json, hashlib, io
from pathlib import Path
from typing import Literal

import cv2
import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import openslide
from openslide.deepzoom import DeepZoomGenerator

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "src"))

from mil_model import ABMIL, HE_TARGETS, MT_TARGETS

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# ── 경로 / 설정 ───────────────────────────────────────────────────────────────
CONFIGS: dict[str, dict] = {
    "HE": {
        "feat_dir":  ROOT / "features_phikon_512_he",
        "wsi_dir":   ROOT / "wsi_he",
        "ckpt":      ROOT / "checkpoints_abmil_phikon_512_he" / "abmil_he_final.pt",
        "targets":   HE_TARGETS,
        "n_targets": len(HE_TARGETS),
        "model_label": "phikon-v2 ABMIL",
    },
    "MT": {
        "feat_dir":  ROOT / "features_hibou_512_mt",
        "wsi_dir":   ROOT / "wsi_mt",
        "ckpt":      ROOT / "checkpoints_abmil_hibou_512_mt" / "abmil_mt_final.pt",
        "targets":   MT_TARGETS,
        "n_targets": len(MT_TARGETS),
        "model_label": "Hibou-L ABMIL",
    },
}

TARGET_META: dict[str, dict] = {
    "fibrosisRatio": {"label": "간질 섬유화",   "unit": "%",  "scale": 100.0},
    "atrophyRatio":  {"label": "세뇨관 위축",   "unit": "%",  "scale": 100.0},
    "tubularInjury": {"label": "세뇨관 손상",   "unit": "%",  "scale": 100.0},
    "inflammation":  {"label": "간질 염증",     "unit": "%",  "scale": 100.0},
    "artHyalinosis": {"label": "소동맥 유리화", "unit": "/3", "scale": 3.0},
}

CACHE_DIR = ROOT / "api" / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# ── 모델 (시작 시 1회 로드) ────────────────────────────────────────────────────
_models: dict[str, ABMIL] = {}


def _load_models() -> None:
    for stain, cfg in CONFIGS.items():
        model = ABMIL(in_dim=1024, n_targets=cfg["n_targets"]).to(DEVICE)
        ckpt = torch.load(cfg["ckpt"], map_location=DEVICE, weights_only=False)
        model.load_state_dict(ckpt["model_state_dict"])
        model.eval()
        _models[stain] = model
        print(f"[startup] {stain} {cfg['model_label']} 로드 완료")


# ── 유틸 ──────────────────────────────────────────────────────────────────────

_COORD_CACHE: dict[str, list[tuple[int, int, int, int]]] = {}  # key → [(x,y,w,h), ...]

def _patch_coords(svs_path: Path) -> list[tuple[int, int, int, int]]:
    """피처 추출과 동일한 조건으로 패치 좌표 재생성. (x, y, w, h) in level-0 pixels."""
    key = str(svs_path)
    if key in _COORD_CACHE:
        return _COORD_CACHE[key]

    THUMB_DS = 32; PATCH_SIZE = 512; TARGET_MAG = 20.0; TISSUE_THR = 0.5
    slide = openslide.OpenSlide(str(svs_path))
    native_mag = float(str(slide.properties.get(openslide.PROPERTY_NAME_OBJECTIVE_POWER, "40")).rstrip("xX "))
    patch_l0 = int(PATCH_SIZE * native_mag / TARGET_MAG)
    w0, h0 = slide.dimensions

    thumb = slide.get_thumbnail((w0 // THUMB_DS, h0 // THUMB_DS))
    thumb_np = np.array(thumb.convert("RGB"))
    hsv = cv2.cvtColor(thumb_np, cv2.COLOR_RGB2HSV)
    _, mask = cv2.threshold(hsv[:, :, 1], 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel), cv2.MORPH_OPEN, kernel)
    mh, mw = mask.shape
    slide.close()

    coords = []
    for y in range(0, h0 - patch_l0, patch_l0):
        for x in range(0, w0 - patch_l0, patch_l0):
            region = mask[int(y/h0*mh):int((y+patch_l0)/h0*mh), int(x/w0*mw):int((x+patch_l0)/w0*mw)]
            if region.size > 0 and region.mean() / 255 >= TISSUE_THR:
                coords.append((x, y, patch_l0, patch_l0))

    _COORD_CACHE[key] = coords
    return coords


def _svs_path(stain: str, slide_id: str) -> Path | None:
    candidates = list(CONFIGS[stain]["wsi_dir"].glob(f"{slide_id}*.svs"))
    return candidates[0] if candidates else None


def _feat_path(stain: str, slide_id: str) -> Path | None:
    p = CONFIGS[stain]["feat_dir"] / f"{slide_id}.pt"
    return p if p.exists() else None


def _cache_path(stain: str, slide_id: str) -> Path:
    key = hashlib.md5(f"{slide_id}_{stain}".encode()).hexdigest()[:12]
    return CACHE_DIR / f"{key}.json"


# ── ABMIL 추론 ────────────────────────────────────────────────────────────────

@torch.no_grad()
def _run_abmil(stain: str, slide_id: str) -> dict:
    feat_p = _feat_path(stain, slide_id)
    if feat_p is None:
        raise HTTPException(404, f"피처 파일 없음: {slide_id} ({stain})")

    feat = torch.load(feat_p, map_location="cpu", weights_only=False).float()
    H = feat.to(DEVICE)

    model = _models[stain]
    preds, attn = model(H)
    preds_np = preds.cpu().numpy()
    attn_np  = attn.cpu().numpy()

    targets = CONFIGS[stain]["targets"]

    # metrics
    metrics = []
    for i, t in enumerate(targets):
        meta = TARGET_META[t]
        raw  = float(preds_np[i])
        val  = round(raw * meta["scale"], 2)
        metrics.append({
            "key":   t,
            "label": meta["label"],
            "value": val,
            "unit":  meta["unit"],
            "raw":   round(raw, 5),
        })

    # 패치별 per-target 기여도 계산
    # H_proj[i]를 struct_head에 통과 → 각 패치가 단독으로 예측하는 값 * attention weight
    H_proj = model.feat_proj(H)                  # [N, 1024]
    patch_preds = model.struct_head(H_proj)       # [N, n_targets] — sigmoid 출력
    # 기여도 = attention × 패치 예측값 (attention이 가중)
    contrib = (attn_np[:, None] * patch_preds.cpu().numpy())  # [N, n_targets]
    # 각 target별로 0~1 정규화
    c_min = contrib.min(axis=0, keepdims=True)
    c_max = contrib.max(axis=0, keepdims=True)
    contrib_norm = (contrib - c_min) / (c_max - c_min + 1e-8)  # [N, n_targets]

    # attention 오버레이 — SVS 위에 표시할 패치 좌표 + 가중치
    svs = _svs_path(stain, slide_id)
    attn_overlays: list[dict] = []
    if svs is not None:
        try:
            coords = _patch_coords(svs)
            slide_obj = openslide.OpenSlide(str(svs))
            w0, h0 = slide_obj.dimensions
            slide_obj.close()

            # 정규화된 attention (0~1)
            attn_min, attn_max = float(attn_np.min()), float(attn_np.max())
            attn_range = attn_max - attn_min or 1.0
            attn_norm = (attn_np - attn_min) / attn_range

            # 상위 30% 기준이되 최소 0.15 이상만 표시 (0%짜리 제외)
            threshold = max(float(np.percentile(attn_norm, 70)), 0.15)
            for idx, (x, y, w, h) in enumerate(coords):
                if idx >= len(attn_norm):
                    break
                weight = float(attn_norm[idx])
                if weight >= threshold:
                    cx = (x + w / 2) / w0
                    cy = (y + h / 2) / w0
                    r  = (w / 2) / w0
                    # 이 패치의 per-target 기여도 (정규화)
                    patch_contrib = {
                        targets[j]: round(float(contrib_norm[idx, j]), 4)
                        for j in range(len(targets))
                    }
                    attn_overlays.append({
                        "cx": round(cx, 6),
                        "cy": round(cy, 6),
                        "r":  round(r, 6),
                        "weight": round(weight, 4),
                        "contrib": patch_contrib,
                    })
        except Exception:
            pass

    # attention heatmap (patch_idx 기반, 하위 호환)
    top_k = min(200, len(attn_np))
    top_idx = np.argsort(attn_np)[::-1][:top_k]
    heatmap = [
        {"patch_idx": int(i), "weight": round(float(attn_np[i]), 5)}
        for i in top_idx
    ]

    return {
        "stain":          stain,
        "slide_id":       slide_id,
        "model_label":    CONFIGS[stain]["model_label"],
        "metrics":        metrics,
        "layers":         _build_layers(stain),
        "report":         _build_report(stain, metrics),
        "heatmap":        heatmap,
        "attn_overlays":  attn_overlays,
        "n_patches":      int(len(attn_np)),
    }


def _build_layers(stain: str) -> list[dict]:
    if stain == "HE":
        # HE 모델 분석 타겟 5가지와 동일하게 맞춤
        return [
            {"key": "fibrosisRatio",  "label": "간질 섬유화",    "color": "rgba(37,99,235,0.45)",  "count": None, "visible": True},
            {"key": "atrophyRatio",   "label": "세뇨관 위축",    "color": "rgba(245,158,11,0.45)", "count": None, "visible": True},
            {"key": "tubularInjury",  "label": "세뇨관 손상",    "color": "rgba(239,68,68,0.45)",  "count": None, "visible": True},
            {"key": "inflammation",   "label": "간질 염증",      "color": "rgba(34,197,94,0.4)",   "count": None, "visible": False},
            {"key": "artHyalinosis",  "label": "소동맥 유리화",  "color": "rgba(168,85,247,0.4)",  "count": None, "visible": False},
        ]
    # MT 모델 분석 타겟 3가지
    return [
        {"key": "fibrosisRatio",  "label": "간질 섬유화 (Collagen)", "color": "rgba(37,99,235,0.45)",  "count": None, "visible": True},
        {"key": "atrophyRatio",   "label": "세뇨관 위축",             "color": "rgba(245,158,11,0.45)", "count": None, "visible": True},
        {"key": "artHyalinosis",  "label": "소동맥 유리화",           "color": "rgba(168,85,247,0.4)",  "count": None, "visible": False},
    ]


def _build_report(stain: str, metrics: list[dict]) -> dict:
    mv = {m["key"]: m["value"] for m in metrics}
    if stain == "HE":
        findings = (
            f"간질 섬유화 {mv.get('fibrosisRatio', 0):.1f}%, "
            f"세뇨관 위축 {mv.get('atrophyRatio', 0):.1f}%. "
            f"세뇨관 손상 {mv.get('tubularInjury', 0):.1f}%, "
            f"간질 염증 {mv.get('inflammation', 0):.1f}%. "
            f"소동맥 유리화 {mv.get('artHyalinosis', 0):.2f}/3."
        )
    else:
        findings = (
            f"간질 섬유화 {mv.get('fibrosisRatio', 0):.1f}%, "
            f"세뇨관 위축 {mv.get('atrophyRatio', 0):.1f}%. "
            f"소동맥 유리화 {mv.get('artHyalinosis', 0):.2f}/3."
        )
    return {
        "findings":  findings,
        "diagnosis": "ABMIL 자동 판독 — 병리과 검토 필요",
        "status":    "draft",
        "updatedAt": None,
    }


# ── DeepZoom 캐시 ─────────────────────────────────────────────────────────────
_dz_cache: dict[str, DeepZoomGenerator] = {}


def _get_dz(stain: str, slide_id: str) -> DeepZoomGenerator:
    key = f"{stain}/{slide_id}"
    if key not in _dz_cache:
        svs = _svs_path(stain, slide_id)
        if svs is None:
            raise HTTPException(404, f"SVS 없음: {slide_id}")
        slide = openslide.OpenSlide(str(svs))
        _dz_cache[key] = DeepZoomGenerator(
            slide, tile_size=256, overlap=1, limit_bounds=True
        )
    return _dz_cache[key]


# ── FastAPI ───────────────────────────────────────────────────────────────────
app = FastAPI(title="WSI Pathology API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    print(f"[startup] device={DEVICE}")
    _load_models()


# ── 헬스체크 ──────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "device": str(DEVICE), "models": list(_models.keys())}


# ── 슬라이드 목록 ─────────────────────────────────────────────────────────────
@app.get("/slides")
def list_slides(stain: str = "HE"):
    stain = stain.upper()
    if stain not in CONFIGS:
        raise HTTPException(400, "stain must be HE or MT")
    feat_dir = CONFIGS[stain]["feat_dir"]
    slides = []
    for pt in sorted(feat_dir.glob("*.pt")):
        sid = pt.stem
        has_svs = _svs_path(stain, sid) is not None
        slides.append({
            "slide_id": sid,
            "stain":    stain,
            "has_svs":  has_svs,
        })
    return {"stain": stain, "slides": slides, "total": len(slides)}


# ── 썸네일 ────────────────────────────────────────────────────────────────────
_THUMB_CACHE: dict[str, bytes] = {}

@app.get("/thumbnail/{stain}/{slide_id}")
def thumbnail(stain: str, slide_id: str, size: int = 400):
    stain = stain.upper()
    if stain not in CONFIGS:
        raise HTTPException(400, "stain must be HE or MT")
    cache_key = f"{stain}/{slide_id}/{size}"
    if cache_key in _THUMB_CACHE:
        return Response(
            content=_THUMB_CACHE[cache_key], media_type="image/jpeg",
            headers={"Cache-Control": "public, max-age=86400"},
        )
    svs = _svs_path(stain, slide_id)
    if svs is None:
        raise HTTPException(404, f"SVS 없음: {slide_id}")
    try:
        slide = openslide.OpenSlide(str(svs))
        thumb = slide.get_thumbnail((size, size))
        slide.close()
        buf = io.BytesIO()
        thumb.save(buf, format="JPEG", quality=82)
        data = buf.getvalue()
        _THUMB_CACHE[cache_key] = data
        return Response(
            content=data, media_type="image/jpeg",
            headers={"Cache-Control": "public, max-age=86400"},
        )
    except Exception as e:
        raise HTTPException(500, str(e))


# ── DeepZoom XML ──────────────────────────────────────────────────────────────
@app.get("/dzi/{stain}/{slide_id}")
def dzi(stain: str, slide_id: str):
    stain = stain.upper()
    dz = _get_dz(stain, slide_id)
    xml = dz.get_dzi("jpeg")
    return Response(content=xml, media_type="application/xml")


# ── DeepZoom 타일 ─────────────────────────────────────────────────────────────
def _serve_tile(stain: str, slide_id: str, level: int, col: int, row: int) -> Response:
    stain = stain.upper()
    dz = _get_dz(stain, slide_id)
    try:
        tile_img = dz.get_tile(level, (col, row))
    except ValueError as e:
        raise HTTPException(404, str(e))
    buf = io.BytesIO()
    tile_img.convert("RGB").save(buf, format="JPEG", quality=80)
    return Response(
        content=buf.getvalue(), media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )

# OSD가 자동으로 구성하는 URL: {dzi_url}_files/{level}/{col}_{row}.jpeg
@app.get("/dzi/{stain}/{slide_id}_files/{level}/{col}_{row}.jpeg")
def dzi_tile(stain: str, slide_id: str, level: int, col: int, row: int):
    return _serve_tile(stain, slide_id, level, col, row)

@app.get("/tiles/{stain}/{slide_id}/{level}/{col}_{row}.jpeg")
def tile(stain: str, slide_id: str, level: int, col: int, row: int):
    return _serve_tile(stain, slide_id, level, col, row)


# ── 추론 ──────────────────────────────────────────────────────────────────────
class AnalyzeRequest(BaseModel):
    slide_id:  str
    stain:     Literal["HE", "MT"] = "HE"
    use_cache: bool = True


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    stain = req.stain.upper()
    if stain not in CONFIGS:
        raise HTTPException(400, "stain must be HE or MT")
    cache_file = _cache_path(stain, req.slide_id)
    if req.use_cache and cache_file.exists():
        with open(cache_file) as f:
            return json.load(f)
    result = _run_abmil(stain, req.slide_id)
    with open(cache_file, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False)
    return result


@app.get("/result/{stain}/{slide_id}")
def get_result(stain: str, slide_id: str):
    stain = stain.upper()
    cache_file = _cache_path(stain, slide_id)
    if not cache_file.exists():
        raise HTTPException(404, "결과 없음 — POST /analyze 먼저 호출")
    with open(cache_file) as f:
        return json.load(f)


# ── 모델 성능 분석 엔드포인트 ────────────────────────────────────────────────
_CACHE_DIR = ROOT / "inference_cache"

@app.get("/model/analysis/{stain}")
def model_analysis(stain: str):
    import math
    stain_key = stain.lower()
    fname = _CACHE_DIR / f"{stain_key}_analysis.json"
    if not fname.exists():
        raise HTTPException(404, f"분석 캐시 없음: {fname.name}")

    with open(fname) as f:
        data = json.load(f)

    slides = [
        s for s in data["slides"]
        if s.get("actuals") and all(v is not None for v in s["actuals"].values())
    ]
    if not slides:
        raise HTTPException(404, "유효한 슬라이드 없음")

    targets = list(slides[0]["preds"].keys())
    stats = []
    scatter: dict[str, list] = {}

    for t in targets:
        preds_raw = [s["preds"].get(t) for s in slides]
        acts_raw  = [s["actuals"].get(t) for s in slides]
        pairs = [(p, a) for p, a in zip(preds_raw, acts_raw) if p is not None and a is not None]
        if not pairs:
            continue
        ps, as_ = zip(*pairs)
        ps_arr = list(ps); as_arr = list(as_)
        n = len(ps_arr)
        mae = sum(abs(p - a) for p, a in zip(ps_arr, as_arr)) / n
        mean_p = sum(ps_arr) / n; mean_a = sum(as_arr) / n
        cov = sum((p - mean_p) * (a - mean_a) for p, a in zip(ps_arr, as_arr)) / n
        std_p = math.sqrt(sum((p - mean_p) ** 2 for p in ps_arr) / n) or 1e-9
        std_a = math.sqrt(sum((a - mean_a) ** 2 for a in as_arr) / n) or 1e-9
        r = cov / (std_p * std_a)
        meta = TARGET_META.get(t, {})
        stats.append({
            "key":   t,
            "label": meta.get("label", t),
            "unit":  meta.get("unit", ""),
            "mae":   round(mae, 2),
            "r":     round(r, 3),
            "n":     n,
        })
        scatter[t] = [
            {"pred": round(float(p), 2), "actual": round(float(a), 2)}
            for p, a in zip(ps_arr, as_arr)
        ]

    return {
        "stain":    stain.upper(),
        "n_slides": len(slides),
        "stats":    stats,
        "scatter":  scatter,
    }


# ── 프론트엔드 정적 파일 서빙 (빌드된 React 앱) ──────────────────────────────
_DIST = ROOT / "frontend" / "dist"
if _DIST.exists():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="frontend")
