#!/bin/bash
cd /home/team3/WSI
source /home/team3/miniconda3/etc/profile.d/conda.sh
conda activate base

echo "[$(date '+%F %T')] Hibou HE 추출 시작"
python src/05g_extract_features_hibou_512_wsi.py \
    --wsi_dir wsi_he --feature_dir features_hibou_512_he --batch_size 256
echo "[$(date '+%F %T')] Hibou HE 완료"

echo "[$(date '+%F %T')] Hibou MT 추출 시작"
python src/05g_extract_features_hibou_512_wsi.py \
    --wsi_dir wsi_mt --feature_dir features_hibou_512_mt --batch_size 256
echo "[$(date '+%F %T')] Hibou MT 완료"
