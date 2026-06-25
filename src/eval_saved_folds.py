"""
저장된 fold 모델로 확장 지표 재평가 (재학습 없음).
MAE / RMSE / R² / Pearson r / Spearman ρ

사용법:
  python src/eval_saved_folds.py \
    --feat_dir   features_phikon_512_he \
    --ckpt_dir   checkpoints_abmil_phikon_512_he \
    --stain      "H&E stain" \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx
"""
import argparse, json, sys
from pathlib import Path

import numpy as np
import torch
from scipy.stats import pearsonr, spearmanr
from sklearn.metrics import r2_score
from sklearn.model_selection import GroupKFold

sys.path.insert(0, str(Path(__file__).parent))
from mil_model import ABMIL, HE_TARGETS, MT_TARGETS
from train_abmil import load_tiv, build_records, seed_everything


@torch.no_grad()
def eval_with_metrics(model, val_records, device, targets):
    model.eval()
    per = {t: {"preds": [], "gts": []} for t in targets}

    for r in val_records:
        feat = torch.load(r["feat_path"], map_location="cpu", weights_only=False).float()
        pred, _ = model(feat.to(device))
        pred_np = pred.cpu().numpy()
        for i, t in enumerate(targets):
            gt = r["targets"][i]
            if np.isnan(gt):
                continue
            per[t]["preds"].append(float(pred_np[i]))
            per[t]["gts"].append(float(gt))

    metrics = {}
    for t in targets:
        p = np.array(per[t]["preds"])
        g = np.array(per[t]["gts"])
        n = len(p)
        if n < 2:
            metrics[t] = {"n": n, "mae": None, "rmse": None,
                          "r2": None, "pearson_r": None, "spearman_rho": None}
            continue

        mae   = float(np.mean(np.abs(p - g))) * 100
        rmse  = float(np.sqrt(np.mean((p - g) ** 2))) * 100
        r2    = float(r2_score(g, p))
        pr, _ = pearsonr(g, p)
        sr, _ = spearmanr(g, p)

        metrics[t] = {
            "n":           n,
            "mae":         round(mae, 3),
            "rmse":        round(rmse, 3),
            "r2":          round(r2, 4),
            "pearson_r":   round(float(pr), 4),
            "spearman_rho": round(float(sr), 4),
        }
    return metrics


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--feat_dir",  required=True)
    parser.add_argument("--ckpt_dir",  required=True)
    parser.add_argument("--stain",     required=True)
    parser.add_argument("--label_csv", required=True)
    parser.add_argument("--tiv_xlsx",  required=True)
    parser.add_argument("--in_dim",    type=int, default=1024)
    parser.add_argument("--folds",     type=int, default=5)
    parser.add_argument("--seed",      type=int, default=42)
    args = parser.parse_args()

    seed_everything(args.seed)
    device  = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    name    = "mt" if "TRI" in args.stain.upper() else "he"
    targets = MT_TARGETS if name == "mt" else HE_TARGETS

    tiv_df  = load_tiv(Path(args.tiv_xlsx))
    records = build_records(Path(args.feat_dir), Path(args.label_csv),
                            tiv_df, args.stain, targets)
    print(f"슬라이드: {len(records)}개  targets: {targets}")

    kf     = GroupKFold(n_splits=args.folds)
    groups = [r["participant_id"] for r in records]

    fold_metrics = []
    for fold, (tr_idx, val_idx) in enumerate(kf.split(records, groups=groups), 1):
        val = [records[i] for i in val_idx]

        ckpt_path = Path(args.ckpt_dir) / f"abmil_{name}_fold{fold}.pt"
        if not ckpt_path.exists():
            print(f"Fold {fold}: 체크포인트 없음 ({ckpt_path})")
            continue

        ckpt  = torch.load(ckpt_path, map_location=device, weights_only=False)
        model = ABMIL(in_dim=args.in_dim, n_targets=len(targets)).to(device)
        model.load_state_dict(ckpt["model_state_dict"])

        metrics = eval_with_metrics(model, val, device, targets)

        print(f"\nFold {fold}  (val={len(val)}슬라이드)")
        for t, m in metrics.items():
            if m["mae"] is not None:
                print(f"  {t}: MAE={m['mae']:.1f}%  RMSE={m['rmse']:.1f}%  "
                      f"R²={m['r2']:.3f}  r={m['pearson_r']:.3f}  ρ={m['spearman_rho']:.3f}")
        fold_metrics.append({"fold": fold, "metrics": metrics})

    # fold 평균 요약
    print(f"\n{'='*62}")
    print(f"  평균 (5-Fold)  —  {args.stain}")
    print(f"{'='*62}")
    metric_keys = ["mae", "rmse", "r2", "pearson_r", "spearman_rho"]
    header = f"  {'Target':<22}" + "".join(f"{k:>11}" for k in metric_keys)
    print(header)
    print("  " + "-" * (22 + 11 * len(metric_keys)))
    summary = {}
    for t in targets:
        row = f"  {t:<22}"
        summary[t] = {}
        for mk in metric_keys:
            vals = [fm["metrics"][t][mk] for fm in fold_metrics
                    if fm["metrics"][t][mk] is not None]
            avg = float(np.mean(vals)) if vals else None
            summary[t][mk] = round(avg, 4) if avg is not None else None
            if avg is not None:
                if mk in ("mae", "rmse"):
                    row += f"{avg:>10.1f}%"
                else:
                    row += f"{avg:>11.3f}"
            else:
                row += f"{'N/A':>11}"
        print(row)

    out_path = Path(args.ckpt_dir) / "cv_metrics_extended.json"
    with open(out_path, "w") as f:
        json.dump({
            "stain":   args.stain,
            "n_slides": len(records),
            "targets": targets,
            "folds":   fold_metrics,
            "summary": summary,
        }, f, indent=2)
    print(f"\n저장: {out_path}")


if __name__ == "__main__":
    main()
