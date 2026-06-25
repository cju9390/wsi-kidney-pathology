#!/bin/bash
# GPU 서버 부팅 시 자동 실행: 다운로드 → feature 추출 → 재학습
# systemd service에 의해 호출됨

set -e
cd /home/team3/WSI

source /home/team3/miniconda3/etc/profile.d/conda.sh
conda activate base

LOG="logs/auto_pipeline.log"
mkdir -p logs wsi_he wsi_mt

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

log "====== 자동 파이프라인 시작 (부팅 트리거) ======"

# ── Step 1: 네트워크 확인 ────────────────────────────────────────────────────
log "Step 1: 네트워크 확인"
for i in $(seq 1 10); do
    curl -s --max-time 5 https://atlas.kpmp.org > /dev/null && break
    log "  네트워크 대기 중... ($i/10)"
    sleep 10
done
curl -s --max-time 5 https://atlas.kpmp.org > /dev/null || { log "네트워크 연결 실패 — 중단"; exit 1; }
log "  네트워크 연결 확인"

# ── Step 2: HE 다운로드 (신규 슬라이드 있을 경우만) ──────────────────────────
HE_NEEDED=$(ls wsi_he/*.svs 2>/dev/null | wc -l)
if [ "$HE_NEEDED" -ge 200 ]; then
    log "Step 2: HE 다운로드 SKIP (이미 ${HE_NEEDED}개)"
else
    log "Step 2: HE 다운로드 시작 (현재 ${HE_NEEDED}개 / 200개 목표)"
    bash kpmp_data/download_he_additional.sh 2>&1 | tee -a "$LOG"
    log "Step 2: HE 다운로드 완료"
fi

# ── Step 3: MT 다운로드 (신규 슬라이드 있을 경우만) ──────────────────────────
MT_NEEDED=$(ls wsi_mt/*.svs 2>/dev/null | wc -l)
if [ "$MT_NEEDED" -ge 247 ]; then
    log "Step 3: MT 다운로드 SKIP (이미 ${MT_NEEDED}개)"
else
    log "Step 3: MT 다운로드 시작 (현재 ${MT_NEEDED}개 / 247개 목표)"
    bash kpmp_data/download_mt_additional.sh 2>&1 | tee -a "$LOG"
    log "Step 3: MT 다운로드 완료"
fi

# ── Step 4: HE feature 추출 ──────────────────────────────────────────────────
HE_FEAT_BEFORE=$(ls features_phikon_512_he/*.pt 2>/dev/null | wc -l)
log "Step 4: HE feature 추출 (기존 ${HE_FEAT_BEFORE}개, 새 SVS 처리)"
python -u src/05b_extract_features_phikon_wsi.py \
    --wsi_dir    wsi_he \
    --feature_dir features_phikon_512_he \
    --batch_size 256 \
    2>&1 | tee -a "$LOG"
HE_FEAT_AFTER=$(ls features_phikon_512_he/*.pt 2>/dev/null | wc -l)
log "Step 4: HE feature 완료 (${HE_FEAT_BEFORE} → ${HE_FEAT_AFTER}개)"

# ── Step 5: MT feature 추출 ──────────────────────────────────────────────────
MT_FEAT_BEFORE=$(ls features_phikon_512_mt/*.pt 2>/dev/null | wc -l)
log "Step 5: MT feature 추출 (기존 ${MT_FEAT_BEFORE}개, 새 SVS 처리)"
python -u src/05b_extract_features_phikon_wsi.py \
    --wsi_dir    wsi_mt \
    --feature_dir features_phikon_512_mt \
    --batch_size 256 \
    2>&1 | tee -a "$LOG"
MT_FEAT_AFTER=$(ls features_phikon_512_mt/*.pt 2>/dev/null | wc -l)
log "Step 5: MT feature 완료 (${MT_FEAT_BEFORE} → ${MT_FEAT_AFTER}개)"

# ── Step 6: ABMIL HE 재학습 ──────────────────────────────────────────────────
log "Step 6: ABMIL HE 재학습 (${HE_FEAT_AFTER}장)"
python -u src/train_abmil.py \
    --feat_dir   features_phikon_512_he \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "H&E stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_phikon_512_he \
    2>&1 | tee -a "$LOG"
log "Step 6: HE 재학습 완료"

# ── Step 7: ABMIL MT 재학습 ──────────────────────────────────────────────────
log "Step 7: ABMIL MT 재학습 (${MT_FEAT_AFTER}장)"
python -u src/train_abmil.py \
    --feat_dir   features_phikon_512_mt \
    --label_csv  kpmp_data/kpmp_wsi_labels.csv \
    --tiv_xlsx   kpmp_data/KPMP_TIV_Descriptor_Scores.xlsx \
    --stain      "TRI stain" \
    --in_dim     1024 \
    --epochs     50 \
    --out_dir    checkpoints_abmil_phikon_512_mt \
    2>&1 | tee -a "$LOG"
log "Step 7: MT 재학습 완료"

log "====== 전체 파이프라인 완료 ======"
log "HE MAE 확인: cat checkpoints_abmil_phikon_512_he/cv_metrics.json"
log "MT MAE 확인: cat checkpoints_abmil_phikon_512_mt/cv_metrics.json"
