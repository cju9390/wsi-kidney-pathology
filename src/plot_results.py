"""
최종 선택 모델 결과 시각화.
  H&E  → phikon-v2  (checkpoints_abmil_phikon_512_he)
  MT   → Hibou-L    (checkpoints_abmil_hibou_512_mt)

저장:
  plots/scatter_he.png      — H&E 타겟별 pred vs actual scatter
  plots/scatter_mt.png      — MT  타겟별 pred vs actual scatter
  plots/metrics_summary.png — 두 stain 지표 요약 바 차트
"""
import json, sys
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.stats import pearsonr
from sklearn.metrics import r2_score
from sklearn.model_selection import GroupKFold
import torch

sys.path.insert(0, str(Path(__file__).parent))
from mil_model import ABMIL, HE_TARGETS, MT_TARGETS
from train_abmil import load_tiv, build_records, seed_everything

BASE     = Path(__file__).parent.parent
OUT_DIR  = BASE / "plots"
OUT_DIR.mkdir(exist_ok=True)

CONFIGS = {
    "he": dict(
        feat_dir  = BASE / "features_phikon_512_he",
        ckpt_dir  = BASE / "checkpoints_abmil_phikon_512_he",
        stain     = "H&E stain",
        targets   = HE_TARGETS,
        name      = "he",
        label     = "H&E  (phikon-v2)",
        color     = "#4C72B0",
    ),
    "mt": dict(
        feat_dir  = BASE / "features_hibou_512_mt",
        ckpt_dir  = BASE / "checkpoints_abmil_hibou_512_mt",
        stain     = "TRI stain",
        targets   = MT_TARGETS,
        name      = "mt",
        label     = "MT  (Hibou-L)",
        color     = "#55A868",
    ),
}

TARGET_SHORT = {
    "fibrosisRatio": "Fibrosis Ratio",
    "atrophyRatio":  "Atrophy Ratio",
    "tubularInjury": "Tubular Injury",
    "inflammation":  "Inflammation",
    "artHyalinosis": "Art. Hyalinosis",
}

LABEL_CSV = BASE / "kpmp_data/kpmp_wsi_labels.csv"
TIV_XLSX  = BASE / "kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx"


@torch.no_grad()
def collect_predictions(cfg: dict, device) -> dict[str, dict]:
    """5-fold CV 전체 예측값·정답 수집."""
    seed_everything(42)
    tiv_df  = load_tiv(TIV_XLSX)
    records = build_records(cfg["feat_dir"], LABEL_CSV, tiv_df,
                            cfg["stain"], cfg["targets"])
    print(f'[{cfg["name"].upper()}] 슬라이드: {len(records)}개')

    kf     = GroupKFold(n_splits=5)
    groups = [r["participant_id"] for r in records]

    all_preds = {t: [] for t in cfg["targets"]}
    all_gts   = {t: [] for t in cfg["targets"]}

    for fold, (_, val_idx) in enumerate(kf.split(records, groups=groups), 1):
        ckpt_path = cfg["ckpt_dir"] / f"abmil_{cfg['name']}_fold{fold}.pt"
        if not ckpt_path.exists():
            print(f"  fold{fold} 체크포인트 없음 — skip"); continue

        ckpt  = torch.load(ckpt_path, map_location=device, weights_only=False)
        model = ABMIL(in_dim=1024, n_targets=len(cfg["targets"])).to(device)
        model.load_state_dict(ckpt["model_state_dict"])
        model.eval()

        for i in val_idx:
            r    = records[i]
            feat = torch.load(r["feat_path"], map_location="cpu",
                              weights_only=False).float()
            pred, _ = model(feat.to(device))
            pred_np = pred.cpu().numpy()

            for j, t in enumerate(cfg["targets"]):
                gt = r["targets"][j]
                if not np.isnan(gt):
                    all_preds[t].append(float(pred_np[j]))
                    all_gts[t].append(float(gt))

    return {t: {"pred": np.array(all_preds[t]),
                "gt":   np.array(all_gts[t])} for t in cfg["targets"]}


def draw_scatter(data: dict, cfg: dict, out_path: Path):
    targets = cfg["targets"]
    n       = len(targets)
    fig, axes = plt.subplots(1, n, figsize=(n * 3.8, 4.2), facecolor="#F8F9FA")
    if n == 1:
        axes = [axes]

    fig.suptitle(f"{cfg['label']}  —  Predicted vs Actual (5-Fold CV)",
                 fontsize=12, fontweight="bold")

    for ax, t in zip(axes, targets):
        p = data[t]["pred"]
        g = data[t]["gt"]
        r, _ = pearsonr(g, p)
        r2   = r2_score(g, p)
        mae  = np.mean(np.abs(p - g)) * 100

        ax.scatter(g, p, alpha=0.45, s=18, color=cfg["color"], edgecolors="none")

        lo = min(g.min(), p.min()) - 0.02
        hi = max(g.max(), p.max()) + 0.02
        ax.plot([lo, hi], [lo, hi], "k--", lw=0.8, alpha=0.5)

        ax.set_xlabel("Actual", fontsize=9)
        ax.set_ylabel("Predicted", fontsize=9)
        ax.set_title(TARGET_SHORT[t], fontsize=10, fontweight="bold")
        ax.set_facecolor("#F8F9FA")
        ax.spines[["top", "right"]].set_visible(False)

        info = f"r={r:.3f}\nR²={r2:.3f}\nMAE={mae:.1f}%\nn={len(p)}"
        ax.text(0.04, 0.97, info, transform=ax.transAxes,
                fontsize=7.5, va="top", family="monospace",
                bbox=dict(boxstyle="round,pad=0.3", fc="white", alpha=0.7))

    plt.tight_layout()
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    print(f"저장: {out_path}")
    plt.close(fig)


def draw_metrics_summary(he_data: dict, mt_data: dict, out_path: Path):
    """MAE / Pearson r / R² 요약 — HE(5) + MT(3) 한 그림."""
    all_targets = [(t, "he") for t in CONFIGS["he"]["targets"]] + \
                  [(t, "mt") for t in CONFIGS["mt"]["targets"]]

    metrics = {}
    for t, stain in all_targets:
        d = he_data[t] if stain == "he" else mt_data[t]
        p, g = d["pred"], d["gt"]
        r, _ = pearsonr(g, p)
        metrics[(t, stain)] = {
            "mae":       np.mean(np.abs(p - g)) * 100,
            "pearson_r": r,
            "r2":        r2_score(g, p),
        }

    METRIC_ROWS = [
        ("mae",       "MAE (%)",   True,  (0, 55)),
        ("pearson_r", "Pearson r", False, (-0.1, 1.0)),
        ("r2",        "R²",        False, (-0.8, 1.0)),
    ]
    colors = {"he": "#4C72B0", "mt": "#55A868"}
    labels = [f"{TARGET_SHORT[t]}\n({'HE' if s=='he' else 'MT'})"
              for t, s in all_targets]
    x = np.arange(len(all_targets))

    fig, axes = plt.subplots(3, 1, figsize=(14, 11), facecolor="#F8F9FA")
    fig.suptitle("H&E (phikon-v2) & MT (Hibou-L)  —  5-Fold CV Metrics Summary",
                 fontsize=12, fontweight="bold")

    for row, (mk, ylabel, is_pct, ylim) in enumerate(METRIC_ROWS):
        ax = axes[row]
        ax.set_facecolor("#F8F9FA")

        for i, (t, stain) in enumerate(all_targets):
            v = metrics[(t, stain)][mk]
            c = colors[stain]
            ax.bar(x[i], v, 0.6, color=c, alpha=0.85,
                   edgecolor="white", linewidth=0.8, zorder=3)
            fmt = f"{v:.1f}%" if is_pct else f"{v:.2f}"
            offset = (ylim[1] - ylim[0]) * 0.02
            ax.text(x[i], v + offset, fmt,
                    ha="center", va="bottom", fontsize=7.5,
                    color="#333")

        ax.set_xticks(x)
        ax.set_xticklabels(labels, fontsize=8.5)
        ax.set_ylabel(ylabel, fontsize=10)
        ax.set_ylim(*ylim)
        ax.axhline(0, color="#999", lw=0.8, ls="--")
        ax.yaxis.grid(True, alpha=0.3, ls="--", zorder=0)
        ax.set_axisbelow(True)
        ax.spines[["top", "right"]].set_visible(False)

        # 구분선 (HE / MT 경계)
        boundary = len(CONFIGS["he"]["targets"]) - 0.5
        ax.axvline(boundary, color="#AAA", lw=1.2, ls=":")

        if row == 0:
            import matplotlib.patches as mpatches
            patches = [
                mpatches.Patch(color=colors["he"], alpha=0.85, label="H&E  (phikon-v2)"),
                mpatches.Patch(color=colors["mt"], alpha=0.85, label="MT  (Hibou-L)"),
            ]
            ax.legend(handles=patches, fontsize=9, loc="upper right",
                      frameon=True, framealpha=0.9)

    plt.tight_layout()
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    print(f"저장: {out_path}")
    plt.close(fig)


def main():
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"device: {device}")

    he_data = collect_predictions(CONFIGS["he"], device)
    mt_data = collect_predictions(CONFIGS["mt"], device)

    draw_scatter(he_data, CONFIGS["he"], OUT_DIR / "scatter_he_512.png")
    draw_scatter(mt_data, CONFIGS["mt"], OUT_DIR / "scatter_mt_512.png")
    draw_metrics_summary(he_data, mt_data, OUT_DIR / "metrics_summary_512.png")

    print("\n완료")


if __name__ == "__main__":
    main()
