#!/bin/bash
LOG="logs/download_additional.log"
mkdir -p logs

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

log "===== 추가 다운로드 시작 ====="

log "HE 추가 다운로드 시작 (129개)"
bash /home/team3/WSI/kpmp_data/download_he_additional.sh 2>&1 | tee -a "$LOG"
log "HE 완료"

log "MT 추가 다운로드 시작 (122개)"
bash /home/team3/WSI/kpmp_data/download_mt_additional.sh 2>&1 | tee -a "$LOG"
log "MT 완료"

log "===== 전체 다운로드 완료 ====="
