"""
슬라이드 유사도 검색 + 시각화.

쿼리 슬라이드의 피처 임베딩(패치 평균 풀링) 기준으로
코사인 유사도가 높은 슬라이드를 찾아 WSI 썸네일 + 병리 점수와 함께 표시.

사용법:
  # 특정 슬라이드 ID로 검색 (부분 매칭)
  python src/similarity_search.py --stain he --query S-2002-014644 --topk 8

  # 인덱스 지정
  python src/similarity_search.py --stain mt --query_idx 5 --topk 6

  # 랜덤 쿼리
  python src/similarity_search.py --stain he --random --topk 8

  # 전체 슬라이드 UMAP 임베딩 시각화 (--mode umap)
  python src/similarity_search.py --stain he --mode umap
"""
import argparse, random, sys
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import torch
import openslide
import pandas as pd
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).parent))
from mil_model import HE_TARGETS, MT_TARGETS
from train_abmil import load_tiv, build_records

BASE      = Path(__file__).parent.parent
LABEL_CSV = BASE / "kpmp_data/kpmp_wsi_labels.csv"
TIV_XLSX  = BASE / "kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx"

WSI_DIRS = {
    "he": BASE / "wsi_he",
    "mt": BASE / "wsi_mt",
}
FEAT_DIRS = {
    "he": BASE / "features_phikon_512_he",
    "mt": BASE / "features_hibou_512_mt",
}
STAIN_FILTER = {
    "he": "H&E stain",
    "mt": "TRI stain",
}
TARGETS = {
    "he": HE_TARGETS,
    "mt": MT_TARGETS,
}
TARGET_SHORT = {
    "fibrosisRatio": "Fibrosis",
    "atrophyRatio":  "Atrophy",
    "tubularInjury": "Tubular",
    "inflammation":  "Inflam.",
    "artHyalinosis": "Art.Hyal.",
}
STAIN_LABEL = {"he": "H&E (phikon-v2)", "mt": "MT (Hibou-L)"}


# ── 임베딩 ──────────────────────────────────────────────────────────────────

def build_embeddings(records: list) -> torch.Tensor:
    """각 슬라이드의 패치 피처를 평균 풀링 → (N, 1024)."""
    embs = []
    for r in records:
        feat = torch.load(r["feat_path"], map_location="cpu", weights_only=False).float()
        embs.append(feat.mean(dim=0))
    return torch.stack(embs)   # (N, 1024)


def cosine_sim(query: torch.Tensor, corpus: torch.Tensor) -> np.ndarray:
    q = query / (query.norm() + 1e-8)
    C = corpus / (corpus.norm(dim=1, keepdim=True) + 1e-8)
    return (C @ q).numpy()


# ── WSI 썸네일 ──────────────────────────────────────────────────────────────

def get_thumbnail(slide_id: str, wsi_dir: Path, size=(320, 320)):
    candidates = list(wsi_dir.glob(f"{slide_id}*.svs"))
    if not candidates:
        return None
    try:
        slide = openslide.OpenSlide(str(candidates[0]))
        thumb = slide.get_thumbnail(size)
        slide.close()
        return np.array(thumb)
    except Exception:
        return None


# ── 점수 텍스트 ─────────────────────────────────────────────────────────────

def score_text(record: dict, targets: list) -> str:
    lines = []
    for t, v in zip(targets, record["targets"]):
        if not np.isnan(v):
            lines.append(f"{TARGET_SHORT[t]}: {v*100:.0f}%")
    return "\n".join(lines)


# ── 유사도 그리드 시각화 ────────────────────────────────────────────────────

def draw_similarity_grid(
    query_idx: int, records: list, embeddings: torch.Tensor,
    wsi_dir: Path, targets: list, stain: str, topk: int, out_path: Path
):
    sims = cosine_sim(embeddings[query_idx], embeddings)
    sims[query_idx] = -2.0   # 자기 자신 제외
    top_idx = np.argsort(sims)[::-1][:topk]
    show = [query_idx] + list(top_idx)

    ncols = min(4, len(show))
    nrows = (len(show) + ncols - 1) // ncols

    fig, axes = plt.subplots(nrows, ncols,
                             figsize=(ncols * 3.8, nrows * 4.4),
                             facecolor="#F5F5F5")
    axes = np.array(axes).reshape(-1) if nrows * ncols > 1 else [axes]

    qid = records[query_idx]["slide_id"]
    fig.suptitle(
        f"{STAIN_LABEL[stain]}  —  Similarity Search\nQuery: {qid}",
        fontsize=11, fontweight="bold", y=1.01,
    )

    for pos, idx in enumerate(show):
        ax = axes[pos]
        r  = records[idx]
        thumb = get_thumbnail(r["slide_id"], wsi_dir)

        if thumb is not None:
            ax.imshow(thumb)
        else:
            ax.set_facecolor("#CCCCCC")
            ax.text(0.5, 0.55, "SVS\nnot found",
                    ha="center", va="center", transform=ax.transAxes,
                    fontsize=9, color="#666")

        ax.set_xticks([]); ax.set_yticks([])

        is_query = (idx == query_idx)
        sim_val  = sims[idx] if not is_query else 1.0

        # 테두리 색
        border_color = "#1D4ED8" if is_query else "#444"
        border_lw    = 3.5 if is_query else 1.0
        for spine in ax.spines.values():
            spine.set_edgecolor(border_color)
            spine.set_linewidth(border_lw)

        # 제목 (슬라이드 ID 약식 + 유사도)
        short_id = r["slide_id"].split("_S-")[-1] if "_S-" in r["slide_id"] else r["slide_id"][:20]
        title_str = f"[Query]  {short_id}" if is_query else f"sim={sim_val:.3f}  {short_id}"
        ax.set_title(title_str, fontsize=7.5,
                     color="#1D4ED8" if is_query else "#222",
                     fontweight="bold" if is_query else "normal",
                     pad=3)

        # 병리 점수 — 이미지 하단 반투명 박스
        sc = score_text(r, targets)
        ax.text(0.02, 0.02, sc, transform=ax.transAxes,
                fontsize=6.5, va="bottom", color="white", family="monospace",
                bbox=dict(boxstyle="round,pad=0.25", fc="#00000088", ec="none"))

    # 빈 subplot 숨김
    for ax in axes[len(show):]:
        ax.set_visible(False)

    plt.tight_layout()
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    print(f"저장: {out_path}")
    plt.close(fig)


# ── UMAP 시각화 ─────────────────────────────────────────────────────────────

def draw_umap(records: list, embeddings: torch.Tensor,
              targets: list, stain: str, out_path: Path):
    try:
        from umap import UMAP
    except ImportError:
        print("umap-learn 미설치:  pip install umap-learn")
        return

    print("UMAP 계산 중...")
    emb_np = embeddings.numpy()
    emb_np = normalize(emb_np)
    reducer = UMAP(n_components=2, n_neighbors=15, min_dist=0.1,
                   metric="cosine", random_state=42)
    umap_2d = reducer.fit_transform(emb_np)

    # 첫 번째 타겟 값으로 색상
    t0 = targets[0]
    vals = np.array([r["targets"][0] for r in records])

    fig, ax = plt.subplots(figsize=(9, 7), facecolor="#F5F5F5")
    ax.set_facecolor("#F5F5F5")
    sc = ax.scatter(umap_2d[:, 0], umap_2d[:, 1],
                    c=vals, cmap="RdYlBu_r",
                    s=30, alpha=0.8, edgecolors="none")
    plt.colorbar(sc, ax=ax, label=f"{TARGET_SHORT[t0]} (0–1)")
    ax.set_title(f"{STAIN_LABEL[stain]}  —  UMAP of Slide Embeddings\n"
                 f"colored by {TARGET_SHORT[t0]}",
                 fontsize=11, fontweight="bold")
    ax.set_xlabel("UMAP-1"); ax.set_ylabel("UMAP-2")
    ax.spines[["top", "right"]].set_visible(False)

    plt.tight_layout()
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    print(f"저장: {out_path}")
    plt.close(fig)


# ── main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stain",     choices=["he", "mt"], required=True)
    parser.add_argument("--mode",      choices=["search", "umap"], default="search")
    parser.add_argument("--query",     type=str, default=None,
                        help="slide_id 일부 (부분 매칭)")
    parser.add_argument("--query_idx", type=int, default=None)
    parser.add_argument("--random",    action="store_true",
                        help="랜덤 쿼리 슬라이드 선택")
    parser.add_argument("--topk",      type=int, default=7)
    parser.add_argument("--out",       type=str, default=None)
    args = parser.parse_args()

    tiv_df  = load_tiv(TIV_XLSX)
    records = build_records(
        FEAT_DIRS[args.stain], LABEL_CSV, tiv_df,
        STAIN_FILTER[args.stain], TARGETS[args.stain],
    )
    print(f"[{args.stain.upper()}] 슬라이드: {len(records)}개")

    print("임베딩 계산 중...")
    embeddings = build_embeddings(records)

    out_dir = BASE / "plots"
    out_dir.mkdir(exist_ok=True)

    if args.mode == "umap":
        out_path = Path(args.out) if args.out else out_dir / f"umap_{args.stain}_512.png"
        draw_umap(records, embeddings, TARGETS[args.stain], args.stain, out_path)
        return

    # 쿼리 결정
    if args.random:
        query_idx = random.randint(0, len(records) - 1)
        print(f"랜덤 쿼리: [{query_idx}]")
    elif args.query is not None:
        matches = [i for i, r in enumerate(records) if args.query in r["slide_id"]]
        if not matches:
            raise SystemExit(f"'{args.query}' 매칭 슬라이드 없음")
        query_idx = matches[0]
    elif args.query_idx is not None:
        query_idx = args.query_idx
    else:
        query_idx = 0

    print(f"쿼리: [{query_idx}] {records[query_idx]['slide_id']}")

    short_id = records[query_idx]["slide_id"][:24]
    out_path = (Path(args.out) if args.out
                else out_dir / f"similarity_{args.stain}_{short_id}.png")

    draw_similarity_grid(
        query_idx, records, embeddings,
        WSI_DIRS[args.stain], TARGETS[args.stain],
        args.stain, args.topk, out_path,
    )


if __name__ == "__main__":
    main()
