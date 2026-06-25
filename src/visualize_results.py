"""
추론 결과 시각화.

사용법:
  python src/visualize_results.py \
    --he_json inference_cache/he_analysis.json \
    --mt_json inference_cache/mt_analysis.json \
    --out_dir plots
"""
import argparse
import json
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.gridspec as gridspec
import seaborn as sns

sns.set_theme(style="whitegrid", font_scale=1.1)
PALETTE = {"HE": "#4C72B0", "MT": "#DD8452"}

HE_LABEL = {
    "fibrosisRatio":  "Interstitial Fibrosis",
    "atrophyRatio":   "Tubular Atrophy",
    "tubularInjury":  "Tubular Injury",
    "inflammation":   "Inflammation",
    "artHyalinosis":  "Arteriolar Hyalinosis",
}
MT_LABEL = {
    "fibrosisRatio":  "Interstitial Fibrosis",
    "atrophyRatio":   "Tubular Atrophy",
    "artHyalinosis":  "Arteriolar Hyalinosis",
}

CV_MAE = {
    "HE_phikon": {
        "fibrosisRatio": 17.5, "atrophyRatio": 12.3,
        "tubularInjury": 20.5, "inflammation": 15.6, "artHyalinosis": 30.5,
    },
    "HE_dinov2": {
        "fibrosisRatio": 17.5, "atrophyRatio": 13.3,
        "tubularInjury": 18.7, "inflammation": 16.8, "artHyalinosis": 28.6,
    },
    "MT_dino": {
        "fibrosisRatio": 15.1, "atrophyRatio": 12.5,
        "artHyalinosis": 40.3,
    },
    "MT_dinov2": {
        "fibrosisRatio": 19.8, "atrophyRatio": 16.1,
        "artHyalinosis": 33.5,
    },
}


def load(path):
    with open(path) as f:
        return json.load(f)


def collect(slides, targets):
    per = {t: {"preds": [], "actuals": []} for t in targets}
    for s in slides:
        for t in targets:
            p = s["preds"].get(t)
            a = s["actuals"].get(t)
            if p is not None and a is not None:
                per[t]["preds"].append(p)
                per[t]["actuals"].append(a)
    return per


# ── 1. Pred vs Actual scatter (HE + MT 각각) ────────────────────────────────
def plot_scatter(per, labels, stain, color, out_dir):
    targets = list(labels.keys())
    n = len(targets)
    ncols = 3
    nrows = (n + ncols - 1) // ncols
    fig, axes = plt.subplots(nrows, ncols, figsize=(5 * ncols, 4.5 * nrows))
    axes = np.array(axes).flatten()

    for i, t in enumerate(targets):
        ax = axes[i]
        p = np.array(per[t]["preds"])
        a = np.array(per[t]["actuals"])
        if len(p) == 0:
            ax.set_visible(False)
            continue
        mae = np.mean(np.abs(p - a))
        lim = max(p.max(), a.max()) * 1.05
        ax.scatter(a, p, alpha=0.5, s=30, color=color, edgecolors="none")
        ax.plot([0, lim], [0, lim], "k--", lw=1, alpha=0.5)
        ax.set_xlim(0, lim); ax.set_ylim(0, lim)
        ax.set_xlabel("Actual (%)")
        ax.set_ylabel("Predicted (%)")
        ax.set_title(f"{labels[t]}\nMAE={mae:.1f}%  n={len(p)}", fontsize=11)

    for j in range(i + 1, len(axes)):
        axes[j].set_visible(False)

    fig.suptitle(f"{stain} — Predicted vs Actual", fontsize=14, fontweight="bold", y=1.01)
    plt.tight_layout()
    out = out_dir / f"scatter_{stain.lower().replace(' ', '_').replace('&', '')}.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


# ── 2. CV MAE 비교 막대그래프 (3자 비교) ────────────────────────────────────
def plot_cv_mae(out_dir):
    fig, axes = plt.subplots(1, 2, figsize=(16, 6))
    x = np.arange(len(HE_LABEL))
    width = 0.35

    # HE: phikon-v2 vs DINOv2-Large
    ax = axes[0]
    he_t = list(HE_LABEL.keys())
    v_phikon = [CV_MAE["HE_phikon"][t] for t in he_t]
    v_dinov2 = [CV_MAE["HE_dinov2"][t] for t in he_t]
    b1 = ax.bar(x - width/2, v_phikon, width, label="phikon-v2 (path.)", color=PALETTE["HE"], alpha=0.9)
    b2 = ax.bar(x + width/2, v_dinov2, width, label="DINOv2-L (general)", color="#8EA9C1", alpha=0.9)
    ax.bar_label(b1, fmt="%.1f", padding=2, fontsize=8)
    ax.bar_label(b2, fmt="%.1f", padding=2, fontsize=8)
    ax.set_xticks(x)
    ax.set_xticklabels([HE_LABEL[t] for t in he_t], rotation=25, ha="right", fontsize=9)
    ax.set_ylim(0, max(v_phikon + v_dinov2) * 1.3)
    ax.set_ylabel("MAE (%)")
    ax.set_title("H&E — phikon-v2 vs DINOv2-Large\n5-fold CV MAE", fontsize=12, fontweight="bold")
    ax.legend(fontsize=9)

    # MT: DINO-KPMP vs DINOv2-Large
    ax = axes[1]
    mt_t = list(MT_LABEL.keys())
    x2 = np.arange(len(mt_t))
    v_dino  = [CV_MAE["MT_dino"][t]   for t in mt_t]
    v_dv2   = [CV_MAE["MT_dinov2"][t] for t in mt_t]
    b1 = ax.bar(x2 - width/2, v_dino,  width, label="DINO-KPMP (domain)", color=PALETTE["MT"], alpha=0.9)
    b2 = ax.bar(x2 + width/2, v_dv2,   width, label="DINOv2-L (general)", color="#E8B48C", alpha=0.9)
    ax.bar_label(b1, fmt="%.1f", padding=2, fontsize=8)
    ax.bar_label(b2, fmt="%.1f", padding=2, fontsize=8)
    ax.set_xticks(x2)
    ax.set_xticklabels([MT_LABEL[t] for t in mt_t], rotation=25, ha="right", fontsize=9)
    ax.set_ylim(0, max(v_dino + v_dv2) * 1.3)
    ax.set_ylabel("MAE (%)")
    ax.set_title("MT — DINO-KPMP vs DINOv2-Large\n5-fold CV MAE", fontsize=12, fontweight="bold")
    ax.legend(fontsize=9)

    plt.tight_layout()
    out = out_dir / "cv_mae_comparison.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


# ── 2b. 4-model 3-way 통합 비교 (공통 4개 타겟) ──────────────────────────────
COMMON_TARGETS = ["fibrosisRatio", "atrophyRatio", "artHyalinosis"]
COMMON_LABEL   = {
    "fibrosisRatio": "Interstitial\nFibrosis",
    "atrophyRatio":  "Tubular\nAtrophy",
    "artHyalinosis": "Arteriolar\nHyalinosis",
}

def plot_3way(out_dir):
    """
    4개 공통 타겟 × 4개 모델 그룹 막대그래프.
    phikon-v2(HE) / DINO-KPMP(MT) / DINOv2-L(HE) / DINOv2-L(MT)
    """
    models = [
        ("phikon-v2\n(HE, path.)",   "#4C72B0", "HE_phikon"),
        ("DINO-KPMP\n(MT, domain)",  "#DD8452", "MT_dino"),
        ("DINOv2-L\n(HE, general)",  "#8EA9C1", "HE_dinov2"),
        ("DINOv2-L\n(MT, general)",  "#E8B48C", "MT_dinov2"),
    ]
    n_t = len(COMMON_TARGETS)
    n_m = len(models)
    width = 0.18
    offsets = np.array([-1.5, -0.5, 0.5, 1.5]) * width
    x = np.arange(n_t)

    fig, ax = plt.subplots(figsize=(13, 6))

    for i, (label, color, key) in enumerate(models):
        vals = [CV_MAE[key][t] for t in COMMON_TARGETS]
        bars = ax.bar(x + offsets[i], vals, width, label=label, color=color, alpha=0.9)
        ax.bar_label(bars, fmt="%.1f", padding=2, fontsize=7.5, rotation=0)

    ax.set_xticks(x)
    ax.set_xticklabels([COMMON_LABEL[t] for t in COMMON_TARGETS], fontsize=11)
    ax.set_ylim(0, 42)
    ax.set_ylabel("MAE (%)", fontsize=12)
    ax.set_title(
        "Feature Extractor Comparison — 4 Common Targets\n"
        "5-fold Cross-Validation MAE  (lower is better)",
        fontsize=13, fontweight="bold",
    )
    ax.legend(fontsize=9, loc="upper right", ncol=2)
    ax.axhline(0, color="black", lw=0.5)

    # 병리특화 모델 최고값 강조선
    best_vals = [min(CV_MAE["HE_phikon"][t], CV_MAE["MT_dino"][t]) for t in COMMON_TARGETS]
    ax.step(
        np.concatenate([x - 0.4, [x[-1] + 0.4]]),
        np.concatenate([best_vals, [best_vals[-1]]]),
        where="post", color="green", lw=1.2, linestyle=":", alpha=0.6, label="_nolegend_",
    )

    plt.tight_layout()
    out = out_dir / "cv_mae_3way.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


# ── 3. IFTA 분포 (fibrosis/atrophy에서 파생) ────────────────────────────────
def compute_ifta(per):
    """iftaRatio = max(fibrosisRatio, atrophyRatio) — 독립 타겟 제거 후 파생."""
    fib_p = np.array(per["fibrosisRatio"]["preds"])
    fib_a = np.array(per["fibrosisRatio"]["actuals"])
    aty_p = np.array(per["atrophyRatio"]["preds"])
    aty_a = np.array(per["atrophyRatio"]["actuals"])
    n = min(len(fib_p), len(aty_p))
    return {
        "preds":   np.maximum(fib_p[:n], aty_p[:n]),
        "actuals": np.maximum(fib_a[:n], aty_a[:n]),
    }


def plot_ifta_dist(he_per, mt_per, out_dir):
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.5))

    for ax, per, stain, color in [
        (axes[0], he_per, "H&E (phikon-v2)", PALETTE["HE"]),
        (axes[1], mt_per, "MT (DINO)", PALETTE["MT"]),
    ]:
        ifta = compute_ifta(per)
        p = ifta["preds"]
        a = ifta["actuals"]
        if len(p) == 0:
            ax.set_visible(False)
            continue
        bins = np.linspace(0, 100, 21)
        ax.hist(a, bins=bins, alpha=0.55, label="Actual", color="gray")
        ax.hist(p, bins=bins, alpha=0.55, label="Predicted", color=color)
        ax.set_xlabel("IFTA (%)")
        ax.set_ylabel("Count")
        ax.set_title(f"{stain}\nIFTA Distribution (derived)  (n={len(p)})", fontsize=11)
        ax.legend()

    plt.tight_layout()
    out = out_dir / "ifta_distribution.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


# ── 4. 슬라이드별 IFTA 예측값 Top/Bottom 20 ──────────────────────────────────
def plot_ifta_topk(he_slides, mt_slides, out_dir):
    fig, axes = plt.subplots(1, 2, figsize=(14, 5))

    for ax, slides, stain, color in [
        (axes[0], he_slides, "H&E", PALETTE["HE"]),
        (axes[1], mt_slides, "MT", PALETTE["MT"]),
    ]:
        valid = [(s["slide_id"].split("_")[-2] if len(s["slide_id"].split("_")) >= 2 else s["slide_id"][:12],
                  max(s["preds"].get("fibrosisRatio", 0) or 0,
                      s["preds"].get("atrophyRatio", 0) or 0))
                 for s in slides
                 if s["preds"].get("fibrosisRatio") is not None
                 and s["preds"].get("atrophyRatio") is not None]
        valid.sort(key=lambda x: x[1], reverse=True)
        top = valid[:10] + valid[-10:]
        labels_k = [x[0] for x in top]
        vals = [x[1] for x in top]
        colors_k = [color if v >= valid[9][1] else "#AAAAAA" for v in vals]
        ax.barh(range(len(top)), vals, color=colors_k)
        ax.set_yticks(range(len(top)))
        ax.set_yticklabels(labels_k, fontsize=8)
        ax.axhline(9.5, color="black", lw=1, linestyle="--", alpha=0.4)
        ax.set_xlabel("Predicted IFTA (%)")
        ax.set_title(f"{stain} — Top/Bottom 10 IFTA\n(Participant ID)", fontsize=11)
        ax.invert_yaxis()

    plt.tight_layout()
    out = out_dir / "ifta_top_bottom.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


# ── 5. MT color_metrics vs predicted fibrosisRatio ───────────────────────────
def plot_color_vs_pred(mt_slides, out_dir):
    col_ratio, pred_fib = [], []
    for s in mt_slides:
        cm = s.get("color_metrics", {})
        cr = cm.get("collagenRatio")
        pf = s["preds"].get("fibrosisRatio")
        if cr is not None and pf is not None:
            col_ratio.append(cr)
            pred_fib.append(pf)

    if not col_ratio:
        return

    col_ratio = np.array(col_ratio)
    pred_fib  = np.array(pred_fib)
    corr = np.corrcoef(col_ratio, pred_fib)[0, 1]

    fig, ax = plt.subplots(figsize=(6, 5))
    ax.scatter(col_ratio, pred_fib, alpha=0.5, s=30, color=PALETTE["MT"], edgecolors="none")
    m, b = np.polyfit(col_ratio, pred_fib, 1)
    x_line = np.linspace(col_ratio.min(), col_ratio.max(), 100)
    ax.plot(x_line, m * x_line + b, "r--", lw=1.5, label=f"r={corr:.2f}")
    ax.set_xlabel("Color Collagen Ratio (%) — Blue pixel analysis")
    ax.set_ylabel("Predicted Fibrosis Ratio (%) — DINO ABMIL")
    ax.set_title("MT: Color Analysis vs Model Prediction\n(Fibrosis)", fontsize=11)
    ax.legend()
    plt.tight_layout()
    out = out_dir / "mt_color_vs_pred.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(f"저장: {out}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--he_json", default="inference_cache/he_analysis.json")
    parser.add_argument("--mt_json", default="inference_cache/mt_analysis.json")
    parser.add_argument("--out_dir", default="plots")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    he = load(args.he_json)
    mt = load(args.mt_json)

    he_targets = list(he["slides"][0]["preds"].keys())
    mt_targets = list(mt["slides"][0]["preds"].keys())

    he_per = collect(he["slides"], he_targets)
    mt_per = collect(mt["slides"], mt_targets)

    print("Generating plots...")
    plot_scatter(he_per, HE_LABEL, "HE", PALETTE["HE"], out_dir)
    plot_scatter(mt_per, MT_LABEL, "MT", PALETTE["MT"], out_dir)
    plot_cv_mae(out_dir)
    plot_3way(out_dir)
    plot_ifta_dist(he_per, mt_per, out_dir)
    plot_ifta_topk(he["slides"], mt["slides"], out_dir)
    plot_color_vs_pred(mt["slides"], out_dir)
    print(f"\nDone. Saved to {out_dir}/")


if __name__ == "__main__":
    main()
