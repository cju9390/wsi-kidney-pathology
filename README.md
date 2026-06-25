# WSI 신장 병리 자동 분석 시스템

신장 조직 Whole Slide Image(WSI)에서 병리 특화 Foundation Model과 ABMIL 딥러닝 모델을 활용해 섬유화·염증·세뇨관 위축 등 병리 지표를 자동으로 정량화하는 시스템입니다.

---

## 프로젝트 개요

| 항목 | 내용 |
|------|------|
| 데이터셋 | KPMP (Kidney Precision Medicine Project) |
| 염색 종류 | H&E (Hematoxylin & Eosin), MT (Masson's Trichrome) |
| 패치 크기 | 512×512 |
| 모델 구조 | ABMIL (Attention-Based Multiple Instance Learning) |
| 교차검증 | 5-fold GroupKFold CV |
| 손실 함수 | Masked MSE |

---

## 분석 대상 병리 지표

**H&E 염색 (5개 지표)**
- 사구체 경화(glomerulosclerosis), 섬유화(fibrosis)
- 염증(inflammation), 세뇨관 위축(tubular atrophy), 혈관 경화(vascular sclerosis)

**MT 염색 (3개 지표)**
- 섬유화(fibrosis), 세뇨관 위축(tubular atrophy), 염증(inflammation)

---

## 인코더 비교 실험

5종 인코더를 동일 조건에서 비교하여 최적 모델 선정

| 인코더 | 염색 | 특징 |
|--------|------|------|
| **phikon-v2** | H&E | 병리 특화 사전학습, H&E 최고 성능 → **최종 선택** |
| **Hibou-L** | MT | 병리 특화 사전학습, MT 최고 성능 → **최종 선택** |
| DINOv2-L | H&E / MT | 범용 Vision Foundation Model |
| DINO (ep90) | H&E / MT | 자체 사전학습 (90 epoch) |
| DINO (ep200) | H&E / MT | 자체 사전학습 (200 epoch) |

> DINOv2-L은 MT 염색에서 섬유화 Pearson r = 0.04, 세뇨관 위축 r = −0.07로 예측력이 사실상 없었으며,
> 자체 DINO 사전학습 모델도 병리 특화 Foundation Model 대비 전반적으로 낮은 성능을 보였습니다.

---

## 주요 결과

### H&E — phikon-v2 + ABMIL (512px)

| 지표 | Pearson r | MAE |
|------|-----------|-----|
| 사구체 경화 | 0.79 | — |
| 섬유화 | **0.82** | — |
| 세뇨관 위축 | 0.76 | — |

### 클러스터링 분석
- UMAP 차원 축소 후 K-Means (k=9) 클러스터링으로 조직 패턴 비지도 분류
- Elbow method + Silhouette score로 최적 k 선정

---

## 시스템 구성

```
.
├── src/                        # ML 파이프라인
│   ├── 01_extract_patches.py   # 패치 추출
│   ├── 02_pretrain_dino.py     # DINO 자체 사전학습
│   ├── 03_extract_features.py  # 특징 추출
│   ├── train_abmil.py          # ABMIL 모델 학습
│   ├── eval_saved_folds.py     # 교차검증 평가
│   ├── compare_models.py       # 인코더 비교
│   ├── plot_results.py         # 결과 시각화
│   ├── similarity_search.py    # 유사 패치 검색
│   └── requirements.txt
├── api/
│   └── main.py                 # FastAPI 추론 API
├── frontend/                   # React + TypeScript 뷰어
├── plots/                      # 결과 그래프
├── figures/                    # 인코더 비교 차트
├── cluster_results/            # 클러스터링 결과
└── run_*.sh                    # 실행 스크립트
```

---

## 실행 방법

### 1. 환경 설정
```bash
pip install -r src/requirements.txt
```

### 2. 패치 추출
```bash
python src/01_extract_patches.py
```

### 3. 특징 추출 (예: phikon-v2, 512px)
```bash
bash run_hibou_extract.sh   # Hibou-L
python src/05b_extract_features_phikon_wsi.py  # phikon-v2
```

### 4. ABMIL 학습
```bash
python src/train_abmil.py
```

### 5. 평가
```bash
python src/eval_saved_folds.py
```

### 6. API 서버 실행
```bash
uvicorn api.main:app --reload
```

---

## 기술 스택

- **딥러닝**: PyTorch, ABMIL, DINO, DINOv2
- **Foundation Model**: phikon-v2, Hibou-L, DINOv2-L
- **분석**: scikit-learn, UMAP, K-Means
- **시각화**: matplotlib, seaborn
- **백엔드**: FastAPI
- **프론트엔드**: React, TypeScript, Vite

---

## 관련 포트폴리오

- Notion: https://www.notion.so/Portfolio-AI-356a28e78b6f818f96d1c1e040fbdc38
- GitHub: https://github.com/cju9390
