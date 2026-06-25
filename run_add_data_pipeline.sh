#!/bin/bash
# 추가 데이터 다운로드 → feature 추출 → 재학습 파이프라인
# 대상: HE 50장 + MT 50장 (grade2-3 artHyalinosis 우선)
set -e

cd /home/team3/WSI
source /home/team3/miniconda3/etc/profile.d/conda.sh
conda activate base

LOG="logs/add_data_pipeline.log"
mkdir -p logs wsi_files_he wsi_files_mt

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

log "====== 추가 데이터 파이프라인 시작 ======"
log "HE 50장 + MT 50장 다운로드 → feature 추출 → 재학습"

# ── Step 1: HE WSI 다운로드 ──────────────────────────────────────────────────
log "Step 1: HE WSI 다운로드 (50장)"
bash kpmp_data/download_he_additional.sh 2>&1 | tee -a "$LOG"

# HE SVS를 wsi_files_he로 이동
mv wsi_files/*_HE_*.svs wsi_files_he/ 2>/dev/null || true
HE_COUNT=$(ls wsi_files_he/*.svs 2>/dev/null | wc -l)
log "HE SVS 다운로드 완료: ${HE_COUNT}개"

# ── Step 2: MT WSI 다운로드 ──────────────────────────────────────────────────
log "Step 2: MT WSI 다운로드 (50장)"
bash kpmp_data/download_mt_additional.sh 2>&1 | tee -a "$LOG"

mv wsi_files/*_TRI_*.svs wsi_files_mt/ 2>/dev/null || true
MT_COUNT=$(ls wsi_files_mt/*.svs 2>/dev/null | wc -l)
log "MT SVS 다운로드 완료: ${MT_COUNT}개"

# ── Step 3: HE feature 추출 (phikon-v2) ──────────────────────────────────────
log "Step 3: HE feature 추출 (phikon-v2)"
python -u src/05b_extract_features_phikon_wsi.py \
    --wsi_dir    wsi_files_he \
    --feature_dir features_phikon_he \
    2>&1 | tee -a "$LOG"

HE_FEAT=$(ls features_phikon_he/*.pt 2>/dev/null | wc -l)
log "HE feature 완료: ${HE_FEAT}개 (기존 122 + 신규 최대 50)"

# ── Step 4: MT feature 추출 (phikon-v2) ──────────────────────────────────────
log "Step 4: MT feature 추출 (phikon-v2)"
python -u src/05b_extract_features_phikon_wsi.py \
    --wsi_dir    wsi_files_mt \
    --feature_dir features_phikon_mt \
    2>&1 | tee -a "$LOG"

MT_FEAT=$(ls features_phikon_mt/*.pt 2>/dev/null | wc -l)
log "MT feature 완료: ${MT_FEAT}개"

# ── Step 5: ABMIL HE 재학습 ──────────────────────────────────────────────────
log "Step 5: ABMIL HE 재학습 (phikon-v2, ${HE_FEAT}장)"
python -u src/train_abmil.py \
    --feat_dir   features_phikon_he \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "H&E stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_phikon_512_he \
    2>&1 | tee -a "$LOG"
log "HE 재학습 완료"

# ── Step 6: ABMIL MT 재학습 ──────────────────────────────────────────────────
log "Step 6: ABMIL MT 재학습 (phikon-v2, ${MT_FEAT}장)"
python -u src/train_abmil.py \
    --feat_dir   features_phikon_mt \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "TRI stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_phikon_512_mt \
    2>&1 | tee -a "$LOG"
log "MT 재학습 완료"

log "====== 전체 파이프라인 완료 ======"
log "로그: $LOG"
echo ""
echo "결과 확인:"
echo "  HE CV MAE: cat checkpoints_abmil_phikon_512_he/cv_metrics.json"
echo "  MT CV MAE: cat checkpoints_abmil_phikon_512_mt/cv_metrics.json"
