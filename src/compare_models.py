"""
3가지 모델 512× ABMIL 결과 비교 그래프.
cv_metrics_extended.json 기반 (MAE / RMSE / Pearson r / Spearman ρ / R²)

저장:
  figures/compare_he_512.png  — H&E (MAE + Pearson r + R²)
  figures/compare_mt_512.png  — MT  (MAE + Pearson r + R²)
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np

MODELS = {
    "phikon-v2": {"he": "checkpoints_abmil_phikon_512_he/cv_metrics_extended.json",
                  "mt": "checkpoints_abmil_phikon_512_mt/cv_metrics_extended.json"},
    "DINOv2-L":  {"he": "checkpoints_abmil_dinov2_512_he/cv_metrics_extended.json",
                  "mt": "checkpoints_abmil_dinov2_512_mt/cv_metrics_extended.json"},
    "Hibou-L":   {"he": "checkpoints_abmil_hibou_512_he/cv_metrics_extended.json",
                  "mt": "checkpoints_abmil_hibou_512_mt/cv_metrics_extended.json"},
}

TARGETS = {
    "he": ["fibrosisRatio", "atrophyRatio", "tubularInjury", "inflammation", "artHyalinosis"],
    "mt": ["fibrosisRatio", "atrophyRatio", "artHyalinosis"],
}
TARGET_SHORT = {
    "fibrosisRatio": "Fibrosis\nRatio",
    "atrophyRatio":  "Atrophy\nRatio",
    "tubularInjury": "Tubular\nInjury",
    "inflammation":  "Inflamma-\ntion",
    "artHyalinosis": "Art.\nHyalinosis",
}
COLORS = {"phikon-v2": "#4C72B0", "DINOv2-L": "#DD8452", "Hibou-L": "#55A868"}
BASE = Path(__file__).parent.parent


def load_summary(path: str) -> dict | None:
    p = BASE / path
    if not p.exists():
        print(f"  [SKIP] {path} 없음")
        return None
    with open(p) as f:
        return json.load(f).get("summary", {})


def get_val(summary: dict | None, target: str, metric: str) -> float | None:
    if summary is None:
        return None
    return summary.get(target, {}).get(metric)


def draw_stain_figure(stain: str, stain_label: str, data: dict, out_path: Path):
    """H&E 또는 MT 전용 figure: 3행(MAE / Pearson r / R²) × n_targets열"""
    targets     = TARGETS[stain]
    model_names = list(MODELS.keys())
    n_t         = len(targets)
    n_m         = len(model_names)

    METRICS = [
        ("mae",       "MAE (%)",       True,  (0, 55),  True),   # (key, ylabel, pct, ylim, lower_better)
        ("pearson_r", "Pearson r",     False, (-0.1, 1.0), False),
        ("r2",        "R²",            False, (-0.8, 1.0), False),
    ]

    bar_w     = 0.22
    group_gap = 1.0
    x         = np.arange(n_t) * group_gap

    fig, axes = plt.subplots(len(METRICS), 1,
                             figsize=(max(10, n_t * 2.4), 12),
                             facecolor="#F8F9FA")
    fig.suptitle(f"{stain_label}  —  Model Comparison (512×, ABMIL 5-Fold CV)",
                 fontsize=13, fontweight="bold", y=1.01)

    for row, (mk, ylabel, is_pct, ylim, lower_better) in enumerate(METRICS):
        ax = axes[row]
        ax.set_facecolor("#F8F9FA")

        # best per target
        best_per_t = {}
        for t in targets:
            vals = [(m, get_val(data[stain][m], t, mk))
                    for m in model_names if get_val(data[stain][m], t, mk) is not None]
            if vals:
                best_per_t[t] = (min if lower_better else max)(vals, key=lambda x: x[1])[0]

        for mi, model in enumerate(model_names):
            offset = (mi - (n_m - 1) / 2) * bar_w
            color  = COLORS[model]
            for ti, t in enumerate(targets):
                v       = get_val(data[stain][model], t, mk)
                xpos    = x[ti] + offset
                is_best = best_per_t.get(t) == model

                if v is not None:
                    ax.bar(xpos, v, bar_w, color=color, alpha=0.88,
                           edgecolor="gold" if is_best else "white",
                           linewidth=2.0 if is_best else 0.8, zorder=3)
                    label = f"{v:.1f}%" if is_pct else f"{v:.2f}"
                    ax.text(xpos, v + (ylim[1] - ylim[0]) * 0.02, label,
                            ha="center", va="bottom", fontsize=7.5,
                            fontweight="bold" if is_best else "normal",
                            color="#B8860B" if is_best else "#333")
                else:
                    ax.bar(xpos, ylim[0] + (ylim[1] - ylim[0]) * 0.01, bar_w,
                           color=color, alpha=0.15, edgecolor="gray",
                           linewidth=0.5, zorder=3)

        ax.set_xticks(x)
        ax.set_xticklabels([TARGET_SHORT[t] for t in targets], fontsize=10)
        ax.set_ylabel(ylabel, fontsize=11)
        ax.set_ylim(*ylim)
        ax.set_xlim(-0.55, (n_t - 1) * group_gap + 0.55)
        ax.axhline(0, color="#999", linewidth=0.8, linestyle="--")
        ax.yaxis.grid(True, alpha=0.3, linestyle="--", zorder=0)
        ax.set_axisbelow(True)
        ax.spines[["top", "right"]].set_visible(False)

        # 범례는 첫 번째 행에만
        if row == 0:
            patches = []
            for m in model_names:
                vals = [get_val(data[stain][m], t, "mae") for t in targets
                        if get_val(data[stain][m], t, "mae") is not None]
                avg = np.mean(vals) if vals else None
                lbl = f"{m}  (avg MAE {avg:.1f}%)" if avg is not None else m
                patches.append(mpatches.Patch(color=COLORS[m], alpha=0.88, label=lbl))
            ax.legend(handles=patches, loc="upper right", fontsize=9,
                      frameon=True, framealpha=0.9, edgecolor="#CCC")
            ax.text(0.01, 0.97, "★ gold border = best per target",
                    transform=ax.transAxes, fontsize=7.5, va="top", color="#B8860B")

    plt.tight_layout()
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    print(f"저장: {out_path}")
    plt.close(fig)


def print_table(data: dict):
    model_names = list(MODELS.keys())
    metric_keys = ["mae", "rmse", "pearson_r", "spearman_rho", "r2"]
    stain_label = {"he": "H&E", "mt": "MT"}

    print("\n" + "=" * 72)
    print("  5-Fold CV 지표 비교 (512×)")
    print("=" * 72)
    for stain in ["he", "mt"]:
        targets = TARGETS[stain]
        print(f"\n[{stain_label[stain]}]")
        for t in targets:
            print(f"\n  {t}")
            header = f"    {'Model':<14}" + "".join(f"{k:>13}" for k in metric_keys)
            print(header)
            print("    " + "-" * (14 + 13 * len(metric_keys)))
            for m in model_names:
                row = f"    {m:<14}"
                for mk in metric_keys:
                    v = get_val(data[stain][m], t, mk)
                    if v is None:
                        row += f"{'N/A':>13}"
                    elif mk in ("mae", "rmse"):
                        row += f"{v:>12.1f}%"
                    else:
                        row += f"{v:>13.3f}"
                print(row)
    print("\n" + "=" * 72)


def main():
    out_dir = BASE / "figures"
    out_dir.mkdir(exist_ok=True)

    data = {"he": {}, "mt": {}}
    for stain in ["he", "mt"]:
        for model, paths in MODELS.items():
            data[stain][model] = load_summary(paths[stain])

    draw_stain_figure("he", "H&E Stain", data, out_dir / "compare_he_512.png")
    draw_stain_figure("mt", "Masson's Trichrome (MT)", data, out_dir / "compare_mt_512.png")

    print_table(data)


if __name__ == "__main__":
    main()
