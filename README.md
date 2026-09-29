# WSI 신장 병리 정량예측 CDSS

신장 생검 Whole Slide Image(WSI)에서 병리 특화 Foundation Model과 ABMIL(Attention-Based Multiple Instance Learning)로 간질 섬유화·세뇨관 위축 등 병리 지표를 **정량예측**하고, 병원 PACS와 연동된 병리과 웹 뷰어에서 AI 결과와 Attention 히트맵을 함께 확인할 수 있게 만든 시스템입니다.

| 항목 | 내용 |
|---|---|
| 기간 | 2026.05 ~ 2026.06 |
| 팀 | CHYM팀 4인 (권미정, 박정환, 이채희, 최주용) |
| 내 역할 | 병리 이미지 정량예측 파이프라인(인코더 비교·ABMIL 학습), PACS 연동 백엔드, SVS→DICOM 변환·업로드, WSI 타일 서버, ABMIL 추론 API, 병리과 뷰어(React/TS) |
| 데이터 | KPMP 공개 WSI — H&E 166장, Masson's Trichrome(MT) 174장 |
| 포트폴리오 | [Notion 상세 페이지](https://www.notion.so/Portfolio-AI-356a28e78b6f818f96d1c1e040fbdc38) |

---

## 문제와 접근

- **범용 모델의 한계 확인**: 범용 Vision Foundation Model인 DINOv2-L은 MT 염색에서 섬유화 r=0.04, 세뇨관 위축 r=−0.07로 예측력이 사실상 없었습니다. 자체 DINO 사전학습(ep90·ep200)도 병리 특화 모델보다 전반적으로 낮았습니다.
- **염색별 인코더 교체**: H&E는 phikon-v2(owkin), MT는 Hibou-L(HistAI)을 최종 채택했습니다.
- **환자 단위 누수 방지**: 5-fold GroupKFold로 같은 환자의 슬라이드가 train/val에 섞이지 않게 했습니다.
- **결측 레이블 처리**: 슬라이드마다 일부 지표가 비어 있어 Masked MSE로 NaN 타겟을 손실에서 제외했습니다.
- **실제 사용 환경까지 연결**: PACS가 DICOM만 받기 때문에 wsidicomizer로 SVS 100장을 DICOM WSI로 변환·업로드하고, OpenSlide + DeepZoom 타일 서버와 React 뷰어를 붙였습니다.

## 파이프라인

```
SVS 슬라이드 (H&E · MT)
  ↓ 조직 영역 검출 — HSV Saturation + Otsu + Morphology
  ↓ 패치 추출 (512×512 px @ 20×)
  ↓ 특징 추출 — phikon-v2 (H&E) / Hibou-L (MT) → 패치별 1024-dim 임베딩
  ↓ ABMIL — feat_proj → Gated Attention → struct_head (5-fold GroupKFold · Masked MSE)
  ↓
FastAPI — PACS 인증(Service ID → 직원 JWT) · case_code 매핑 · DeepZoom 타일 · ABMIL 추론
  ↓
React 뷰어 — OpenSeadragon + Attention 오버레이 Canvas + 지표 패널
```

## 분석 지표

| 키 | 지표 | 적용 염색 |
|---|---|---|
| `fibrosisRatio` | 간질 섬유화 | H&E · MT |
| `atrophyRatio` | 세뇨관 위축 | H&E · MT |
| `tubularInjury` | 세뇨관 손상 | H&E |
| `inflammation` | 간질 염증 | H&E |
| `artHyalinosis` | 소동맥 유리화 (0–3 등급, ÷3 정규화) | H&E · MT |

## 결과 (5-fold CV 평균)

### H&E — phikon-v2 + ABMIL (166장)

| 지표 | MAE | Pearson r | Spearman ρ | R² |
|---|---|---|---|---|
| 간질 섬유화 | 16.8% | 0.63 | 0.62 | 0.31 |
| **세뇨관 위축** | **12.8%** | **0.69** | **0.74** | **0.45** |
| 세뇨관 손상 | 18.6% | 0.25 | 0.20 | −0.24 |
| 간질 염증 | 15.5% | 0.52 | 0.62 | 0.23 |
| 소동맥 유리화 | 31.3% | 0.38 | 0.40 | −0.03 |

### MT — Hibou-L + ABMIL (174장)

| 지표 | MAE | Pearson r | Spearman ρ | R² |
|---|---|---|---|---|
| 간질 섬유화 | 17.8% | 0.55 | 0.51 | 0.20 |
| 세뇨관 위축 | 15.7% | 0.55 | 0.55 | 0.23 |
| 소동맥 유리화 | 35.6% | 0.33 | 0.35 | −0.14 |

- 세뇨관 위축이 두 염색 모두에서 가장 안정적이었습니다.
- 세뇨관 손상·소동맥 유리화는 R²가 0 이하로, 현재 모델로는 신뢰할 수 없는 지표입니다. 소동맥 유리화는 0점 레이블이 과다한 분포 편향이 원인으로 보입니다.
- 소동맥 유리화 MAE는 정규화(÷3) 기준이며, 등급으로 환산하면 H&E 0.94점, MT 1.07점 차이입니다.

![H&E Predicted vs Actual](plots/scatter_he_512.png)
![H&E 인코더 비교](figures/compare_he_512.png)
![MT 인코더 비교](figures/compare_mt_512.png)

## 인코더 비교

| 인코더 | 패치 | 염색 | 결과 |
|---|---|---|---|
| **phikon-v2** (owkin) | 512 | H&E | **최종 채택** — H&E 평균 MAE 최저(19.0%) |
| **Hibou-L** (HistAI) | 512 | MT | **최종 채택** — MT 최고 성능 |
| DINOv2-L (Meta) | 256, 512 | H&E · MT | 범용 모델, MT에서 예측력 없음 |
| DINO 자체 사전학습 | 256 | H&E · MT | ep90 / ep200, 병리 특화 모델 대비 낮음 |

## 추가 분석

- **슬라이드 클러스터링**: UMAP + K-Means(k=9, Elbow·Silhouette로 선정)로 조직 패턴 비지도 분류 (`cluster_results/`)
- **유사 슬라이드 검색**: `src/similarity_search.py`

## 알려진 한계

- 슬라이드의 약 85%가 한 SVS 파일에 조직 코어 2개를 포함하고 있어, 특징 추출 시 두 코어의 패치가 섞여 처리됩니다.
- 공개 데이터 1개 출처(KPMP)만 사용해 외부 검증은 하지 않았습니다.

## 폴더 구조

```
src/            ML 파이프라인 (패치 추출, 특징 추출, DINO 사전학습, ABMIL 학습·평가, 인코더 비교)
api/main.py     FastAPI 추론 API
frontend/       React + TypeScript 뷰어
convert_to_dicom.py   SVS → DICOM WSI 변환
plots/ figures/ cluster_results/   결과 그래프
run_*.sh        실행 스크립트
```

## 실행

```bash
pip install -r src/requirements.txt
python src/01_extract_patches.py                  # 패치 추출
python src/05b_extract_features_phikon_wsi.py     # H&E 특징 추출 (phikon-v2)
bash run_hibou_extract.sh                         # MT 특징 추출 (Hibou-L)
python src/train_abmil.py                         # ABMIL 학습
python src/eval_saved_folds.py                    # 교차검증 평가
uvicorn api.main:app --reload                     # 추론 API
```

## 기술 스택

PyTorch · HuggingFace Transformers · ABMIL · phikon-v2 · Hibou-L · DINOv2 · OpenSlide · wsidicomizer · scikit-learn · UMAP · FastAPI · React 18 · TypeScript · Vite · OpenSeadragon
