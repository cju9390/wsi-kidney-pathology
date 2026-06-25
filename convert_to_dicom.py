"""
SVS → DICOM WSI 일괄 변환
  wsi_he_local/*.svs  →  dicom_output/he/{slide_name}/
  wsi_mt_local/*.svs  →  dicom_output/mt/{slide_name}/

실행:
  python convert_to_dicom.py
  python convert_to_dicom.py --stain HE      # HE만
  python convert_to_dicom.py --stain MT      # MT만
  python convert_to_dicom.py --dry-run       # 변환 없이 목록만 확인
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).parent

CONFIGS = {
    "HE": {
        "src": ROOT / "wsi_he_local",
        "dst": ROOT / "dicom_output" / "he",
    },
    "MT": {
        "src": ROOT / "wsi_mt_local",
        "dst": ROOT / "dicom_output" / "mt",
    },
}


def convert_one(svs: Path, out_dir: Path, wsi_cls, dry_run: bool) -> bool:
    # 이미 변환된 경우 건너뜀
    if out_dir.exists() and list(out_dir.glob("*.dcm")):
        dcm_count = len(list(out_dir.glob("*.dcm")))
        print(f"  [skip] {svs.name}  (이미 {dcm_count}개 .dcm 존재)")
        return True

    out_dir.mkdir(parents=True, exist_ok=True)
    if dry_run:
        print(f"  [dry] {svs.name} → {out_dir}")
        return True

    try:
        with wsi_cls.open(str(svs)) as wsi:
            wsi.save(str(out_dir))
        dcm_files = list(out_dir.glob("*.dcm"))
        print(f"  [OK]   {svs.name} → {len(dcm_files)}개 .dcm 생성")
        return True
    except Exception as e:
        print(f"  [FAIL] {svs.name}")
        print(f"         {e}")
        return False


def run(stains: list[str], dry_run: bool, wsi_cls) -> None:
    total_ok = total_fail = 0

    for stain in stains:
        cfg = CONFIGS[stain]
        src_dir: Path = cfg["src"]
        dst_dir: Path = cfg["dst"]

        print(f"\n{'='*55}")
        print(f"  [{stain}]  {src_dir}  →  {dst_dir}")
        print(f"{'='*55}")

        if not src_dir.exists():
            print(f"  [skip] 폴더 없음: {src_dir}")
            continue

        svs_files = sorted(src_dir.glob("*.svs"))
        if not svs_files:
            print(f"  [skip] SVS 파일 없음")
            continue

        print(f"  대상: {len(svs_files)}개 슬라이드\n")
        for svs in svs_files:
            slide_out = dst_dir / svs.stem
            ok = convert_one(svs, slide_out, wsi_cls, dry_run)
            if ok:
                total_ok += 1
            else:
                total_fail += 1

    print(f"\n{'='*55}")
    print(f"  완료: 성공 {total_ok}개 / 실패 {total_fail}개")
    if total_fail:
        print(f"  실패한 슬라이드는 위 [FAIL] 항목을 확인하세요.")
    print(f"{'='*55}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SVS → DICOM WSI 변환")
    parser.add_argument("--stain",   choices=["HE", "MT"], default=None,
                        help="변환할 염색 (기본: 둘 다)")
    parser.add_argument("--dry-run", action="store_true",
                        help="실제 변환 없이 대상 목록만 출력")
    args = parser.parse_args()

    try:
        from wsidicomizer import WsiDicomizer
    except ImportError:
        print("[ERROR] wsidicomizer가 설치되어 있지 않습니다.")
        print(f"        현재 Python: {sys.executable}")
        print("        pip install wsidicomizer  후 다시 실행하세요.")
        sys.exit(1)

    stains = [args.stain] if args.stain else ["HE", "MT"]
    run(stains, dry_run=args.dry_run, wsi_cls=WsiDicomizer)
