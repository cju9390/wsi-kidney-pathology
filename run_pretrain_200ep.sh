#!/bin/bash
# ─── 경로 설정 (서버 환경에 맞게 수정) ─────────────────────────────────────
PATCH_DIR="/home/team3/WSI/patches"
OUTPUT_DIR="$HOME/WSI/checkpoints"
LOG_FILE="$HOME/WSI/logs/pretrain_200ep.log"
CONDA_ENV="base"               # ← 사용하는 conda 환경명 (base면 그대로)
# ────────────────────────────────────────────────────────────────────────────

# conda 활성화 (cron은 PATH가 없어서 명시적으로 해야 함)
source "/home/team3/miniconda3/etc/profile.d/conda.sh" \
    || { echo "[ERROR] conda 활성화 실패"; exit 1; }
conda activate "$CONDA_ENV"

mkdir -p "$HOME/WSI/logs"
cd "$HOME/WSI" || { echo "[ERROR] ~/WSI 폴더 없음"; exit 1; }

# 이미 완료됐으면 실행 안 함
if [ -f "$OUTPUT_DIR/dino_backbone_final.pt" ]; then
    echo "[$(date)] 학습 이미 완료됨 (dino_backbone_final.pt 존재). 종료."
    exit 0
fi

# PATCH_DIR 검증
if [ "$PATCH_DIR" = "/path/to/patches" ] || [ ! -d "$PATCH_DIR" ]; then
    echo "[ERROR] PATCH_DIR이 설정되지 않았거나 존재하지 않습니다: $PATCH_DIR"
    exit 1
fi

# 가장 최신 체크포인트 자동 탐색
LATEST=$(ls -t "$OUTPUT_DIR"/dino_ep*.pt 2>/dev/null | head -1)
if [ -n "$LATEST" ]; then
    RESUME_ARG="--resume $LATEST"
    echo "[$(date)] Resume: $LATEST"
else
    RESUME_ARG=""
    echo "[$(date)] 체크포인트 없음 — epoch 0부터 시작"
fi

echo "[$(date)] DINO Pretraining 200 epoch 시작"

nohup python src/02_pretrain_dino.py \
    --patch_dir   "$PATCH_DIR"  \
    --output_dir  "$OUTPUT_DIR" \
    --epochs      200           \
    --batch_size  64            \
    --num_workers 8             \
    --save_every  5             \
    $RESUME_ARG                 \
    >> "$LOG_FILE" 2>&1 &

PID=$!
echo $PID > "$HOME/WSI/pretrain.pid"
echo "[$(date)] PID: $PID — 로그: $LOG_FILE"
