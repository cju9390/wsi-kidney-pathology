"""
KPMP 데이터 준비: 매니페스트 + 임상 메타 → WSI 목록 + 정답 라벨 생성
사용법:
  python src/kpmp_prepare.py \
    --manifest kpmp_manifest.csv \
    --clinical kpmp_clinical.csv \
    --out_dir kpmp_data \
    --stains HE TRI
"""
import argparse
import pandas as pd
from pathlib import Path


STAIN_MAP = {
    "HE":  ["H&E stain", "Frozen H&E stain"],
    "TRI": ["TRI stain"],
    "PAS": ["PAS stain"],
}

LABEL_COLS = [
    "Participant ID",
    "Primary Adjudicated Category",
    "Enrollment Category",
    "KDIGO Stage",
    "Baseline eGFR (ml/min/1.73m2)",
    "Albuminuria (mg) (Binned)",
    "A1c (%) (Binned)",
    "Diabetes History",
    "Hypertension History",
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True,
                        help="KPMP Repository에서 받은 CSV 매니페스트")
    parser.add_argument("--clinical",  required=True,
                        help="KPMP 임상 메타데이터 CSV")
    parser.add_argument("--out_dir",   default="kpmp_data")
    parser.add_argument("--stains",    nargs="+", default=["HE", "TRI"],
                        choices=list(STAIN_MAP.keys()))
    args = parser.parse_args()

    Path(args.out_dir).mkdir(exist_ok=True)

    # 1. 매니페스트 로드
    mf = pd.read_csv(args.manifest)
    print(f"전체 파일 수: {len(mf)}")
    print(f"컬럼: {list(mf.columns)}")

    # 2. H&E / TRI 필터
    target_workflows = []
    for s in args.stains:
        target_workflows += STAIN_MAP[s]

    wsi = mf[mf["Workflow Type"].isin(target_workflows)].copy()
    wsi = wsi[wsi["Data Format"] == "svs"]
    print(f"\n대상 WSI 수: {len(wsi)}")
    print(wsi["Workflow Type"].value_counts())

    # 3. 임상 메타 로드 + Participant ID 기준 join
    clin = pd.read_csv(args.clinical)
    avail = [c for c in LABEL_COLS if c in clin.columns]
    clin = clin[avail].drop_duplicates("Participant ID")

    merged = wsi.merge(
        clin,
        left_on="Participant ID",
        right_on="Participant ID",
        how="left"
    )

    # 4. 정답 라벨 분포 확인
    if "Primary Adjudicated Category" in merged.columns:
        print("\n=== 정답 라벨 분포 ===")
        print(merged["Primary Adjudicated Category"].value_counts())

    # 5. 저장
    out_csv = Path(args.out_dir) / "kpmp_wsi_labels.csv"
    merged.to_csv(out_csv, index=False)
    print(f"\n저장: {out_csv}  ({len(merged)}행)")

    # 6. 다운로드 스크립트 생성 (open access만)
    # KPMP Atlas open-access 다운로드 URL 패턴:
    #   https://atlas.kpmp.org/api/v1/file/download/{Internal Package ID}/{File Name}
    KPMP_BASE = "https://atlas.kpmp.org/api/v1/file/download"

    open_files = merged[merged["Access"] == "open"] if "Access" in merged.columns \
                 else merged
    dl_script = Path(args.out_dir) / "download_wsi.sh"
    count = 0
    with open(dl_script, "w") as f:
        f.write("#!/bin/bash\nset -e\nmkdir -p wsi_files\n\n")
        for _, row in open_files.iterrows():
            fname  = row.get("File Name", "")
            pkg_id = row.get("Internal Package ID", "")
            # 매니페스트에 URL 컬럼이 있으면 우선 사용
            url = row.get("Download URL", row.get("URL", ""))
            if not url and pkg_id and fname:
                url = f"{KPMP_BASE}/{pkg_id}/{fname}"
            if url and fname:
                f.write(f'wget -c -q --show-progress -O "wsi_files/{fname}" "{url}"\n')
                count += 1
    print(f"다운로드 스크립트: {dl_script}  ({count}개 파일)")


if __name__ == "__main__":
    main()
