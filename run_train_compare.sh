#!/bin/bash
cd /home/team3/WSI
source /home/team3/miniconda3/etc/profile.d/conda.sh
conda activate base

echo "[$(date '+%F %T')] DINOv2-L 512 HE 학습 시작"
python src/train_abmil.py \
    --feat_dir   features_dinov2_512_he \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "H&E stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_dinov2_512_he
echo "[$(date '+%F %T')] DINOv2-L 512 HE 완료"

echo "[$(date '+%F %T')] DINOv2-L 512 MT 학습 시작"
python src/train_abmil.py \
    --feat_dir   features_dinov2_512_mt \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "TRI stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_dinov2_512_mt
echo "[$(date '+%F %T')] DINOv2-L 512 MT 완료"

echo "[$(date '+%F %T')] Hibou-L 512 HE 학습 시작"
python src/train_abmil.py \
    --feat_dir   features_hibou_512_he \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "H&E stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_hibou_512_he
echo "[$(date '+%F %T')] Hibou-L 512 HE 완료"

echo "[$(date '+%F %T')] Hibou-L 512 MT 학습 시작"
python src/train_abmil.py \
    --feat_dir   features_hibou_512_mt \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "TRI stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_hibou_512_mt
echo "[$(date '+%F %T')] Hibou-L 512 MT 완료"

echo "[$(date '+%F %T')] 전체 학습 완료 — 비교 그래프 생성"
python src/compare_models.py
