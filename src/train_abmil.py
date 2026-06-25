"""
ABMIL 구조 지표 회귀 훈련 (TIV 병리 점수 기반) — 5-fold CV.

사용법:
  python src/train_abmil.py \
    --feat_dir  ~/WSI/features_phikon_512_he \
    --label_csv ~/WSI/kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx  ~/WSI/kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain     "H&E stain" \
    --out_dir   ~/WSI/checkpoints_abmil_phikon_512_he
"""
import argparse, json, random
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from sklearn.model_selection import GroupKFold

import sys
sys.path.insert(0, str(Path(__file__).parent))
from mil_model import ABMIL, HE_TARGETS, MT_TARGETS


def seed_everything(seed=42):
    random.seed(seed); np.random.seed(seed)
    torch.manual_seed(seed); torch.cuda.manual_seed_all(seed)


def load_tiv(xlsx_path: Path) -> pd.DataFrame:
    xl  = pd.ExcelFile(xlsx_path)
    df  = xl.parse("Data Table", header=None)
    df.columns = df.iloc[3]
    df  = df.iloc[4:].reset_index(drop=True)

    out = pd.DataFrame()
    out["Participant ID"] = df["Participant ID"].astype(str)

    # 퍼센트 컬럼 (0-100 → 0-1)
    pct_map = {
        "fibrosisRatio": "Cortex: Interstitial Fibrosis: Percent",
        "atrophyRatio":  "Cortex: Tubular Atrophy: Common Type: Percent",
        "tubularInjury": "Cortex: Tubular Injury Other: Percent",
        "inflammation":  "Cortex: Interstitial Monuclear WBC: Percent",
    }
    for key, col in pct_map.items():
        out[key] = pd.to_numeric(df[col], errors="coerce") / 100.0

    # IFTA = max(IF, TA)
    out["iftaRatio"] = out[["fibrosisRatio", "atrophyRatio"]].max(axis=1)

    # 소동맥 유리화: 0/1/2/3 스케일 → /3 → [0,1], 999/'N'=NaN
    hya_col = "Cortex and Medulla: Arteriolar Hyalinosis: Arteriolar Hyalinosis: Presence"
    hya = pd.to_numeric(df[hya_col], errors="coerce")
    hya[hya == 999] = np.nan
    out["artHyalinosis"] = hya / 3.0

    return out


def build_records(feat_dir: Path, label_csv: Path, tiv_df: pd.DataFrame,
                  stain_filter: str, targets: list) -> list:
    wsi = pd.read_csv(label_csv)
    wsi = wsi[wsi["Workflow Type"] == stain_filter].copy()
    wsi["slide_id"] = wsi["File Name"].apply(lambda x: Path(x).stem)
    wsi["Participant ID"] = wsi["Participant ID"].astype(str)
    merged = wsi.merge(tiv_df, on="Participant ID", how="inner")

    records = []
    for _, row in merged.iterrows():
        feat_path = feat_dir / f"{row['slide_id']}.pt"
        if not feat_path.exists():
            continue
        tgt_vals = [row.get(t, np.nan) for t in targets]
        if all(np.isnan(float(v)) if not isinstance(v, float) else np.isnan(v)
               for v in tgt_vals):
            continue
        records.append({
            "slide_id":       row["slide_id"],
            "participant_id": str(row["Participant ID"]),
            "feat_path":      str(feat_path),
            "targets":        [float(v) for v in tgt_vals],
        })
    return records


class SlideDataset(Dataset):
    def __init__(self, records): self.records = records
    def __len__(self): return len(self.records)
    def __getitem__(self, idx):
        r = self.records[idx]
        feat = torch.load(r["feat_path"], map_location="cpu", weights_only=False).float()
        tgt  = torch.tensor(r["targets"], dtype=torch.float)
        return feat, tgt


def collate_fn(batch):
    feats, tgts = zip(*batch)
    return list(feats), torch.stack(tgts)


def masked_mse(pred: torch.Tensor, tgt: torch.Tensor) -> torch.Tensor:
    """NaN 타겟은 손실 계산에서 제외."""
    mask = ~tgt.isnan()
    if not mask.any():
        return pred.sum() * 0.0
    return ((pred[mask] - tgt[mask]) ** 2).mean()


def train_one_fold(train_records, device, epochs, lr, in_dim, n_targets):
    model     = ABMIL(in_dim=in_dim, n_targets=n_targets).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)
    loader    = DataLoader(SlideDataset(train_records), batch_size=1,
                           shuffle=True, collate_fn=collate_fn)
    for _ in range(epochs):
        model.train()
        for feats, tgts in loader:
            tgts = tgts.to(device)
            optimizer.zero_grad()
            losses = []
            for feat, tgt in zip(feats, tgts):
                pred, _ = model(feat.to(device))
                losses.append(masked_mse(pred, tgt))
            torch.stack(losses).mean().backward()
            optimizer.step()
        scheduler.step()
    return model


@torch.no_grad()
def eval_fold(model, val_records, device, targets):
    model.eval()
    per_target = {t: {"preds": [], "gts": []} for t in targets}
    for r in val_records:
        feat = torch.load(r["feat_path"], map_location="cpu", weights_only=False).float()
        pred, _ = model(feat.to(device))
        pred_np = pred.cpu().numpy()
        for i, t in enumerate(targets):
            gt = r["targets"][i]
            if np.isnan(gt): continue
            per_target[t]["preds"].append(pred_np[i])
            per_target[t]["gts"].append(gt)

    metrics = {}
    for t in targets:
        p = np.array(per_target[t]["preds"])
        g = np.array(per_target[t]["gts"])
        if len(p) == 0:
            metrics[t] = {"mae": None, "n": 0}
            continue
        mae = float(np.mean(np.abs(p - g))) * 100   # 퍼센트 단위로 환산
        metrics[t] = {"mae": round(mae, 2), "n": len(p)}
    return metrics


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--feat_dir",  required=True)
    parser.add_argument("--label_csv", required=True)
    parser.add_argument("--tiv_xlsx",  required=True)
    parser.add_argument("--stain",     required=True, help="'H&E stain' | 'TRI stain'")
    parser.add_argument("--in_dim",    type=int,   default=1024)
    parser.add_argument("--epochs",    type=int,   default=50)
    parser.add_argument("--folds",     type=int,   default=5)
    parser.add_argument("--lr",        type=float, default=1e-4)
    parser.add_argument("--seed",      type=int,   default=42)
    parser.add_argument("--out_dir",   required=True)
    args = parser.parse_args()

    seed_everything(args.seed)
    device  = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    out_dir = Path(args.out_dir); out_dir.mkdir(parents=True, exist_ok=True)
    name    = "mt" if "TRI" in args.stain.upper() else "he"
    targets = MT_TARGETS if name == "mt" else HE_TARGETS
    print(f"device={device}  stain={args.stain}  name={name}  targets={targets}  epochs={args.epochs}")

    tiv_df  = load_tiv(Path(args.tiv_xlsx))
    records = build_records(Path(args.feat_dir), Path(args.label_csv), tiv_df, args.stain, targets)
    print(f"슬라이드 (TIV 매칭): {len(records)}개")
    if len(records) < args.folds * 2:
        raise SystemExit("슬라이드 수 부족")

    kf = GroupKFold(n_splits=args.folds)
    groups = [r["participant_id"] for r in records]
    n_participants = len(set(groups))
    print(f"고유 Participant: {n_participants}명  (슬라이드 {len(records)}개)")
    fold_metrics = []

    for fold, (tr_idx, val_idx) in enumerate(kf.split(records, groups=groups), 1):
        tr  = [records[i] for i in tr_idx]
        val = [records[i] for i in val_idx]
        print(f"\nFold {fold}/{args.folds}  train={len(tr)} val={len(val)}")

        seed_everything(args.seed + fold)
        model   = train_one_fold(tr, device, args.epochs, args.lr, args.in_dim, len(targets))
        metrics = eval_fold(model, val, device, targets)

        for t, m in metrics.items():
            if m["mae"] is not None:
                print(f"  {t}: MAE={m['mae']:.1f}%  (n={m['n']})")
        fold_metrics.append({"fold": fold, "metrics": metrics})

        torch.save({"model_state_dict": model.state_dict(), "metrics": metrics},
                   out_dir / f"abmil_{name}_fold{fold}.pt")

    with open(out_dir / "cv_metrics.json", "w") as f:
        json.dump({"stain": args.stain, "n_slides": len(records),
                   "folds": fold_metrics}, f, indent=2)

    print("\n전체 데이터로 최종 모델 훈련 중...")
    seed_everything(args.seed)
    final = train_one_fold(records, device, args.epochs, args.lr, args.in_dim, len(targets))
    torch.save({"model_state_dict": final.state_dict(), "targets": targets},
               out_dir / f"abmil_{name}_final.pt")
    print(f"저장: {out_dir}/abmil_{name}_final.pt")


if __name__ == "__main__":
    main()
