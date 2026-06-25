"""
H&E SVS 파일에서 tissue patch를 추출합니다.
출력: output_dir/{slide_id}/{x}_{y}.png

MT 버전(01_extract_patches.py)과의 차이:
  - HSV saturation 기반 tissue mask — H&E 흰 배경을 grayscale Otsu보다 정확하게 분리
  - 저장 포맷 PNG (무손실, H&E 색상 보존)
"""
import argparse
import os
from pathlib import Path

import cv2
import numpy as np
import openslide
from tqdm import tqdm

PATCH_SIZE       = 256
TARGET_MAG       = 20.0
TISSUE_THRESHOLD = 0.5
THUMB_DOWNSAMPLE = 32


def get_tissue_mask(slide: openslide.OpenSlide) -> np.ndarray:
    """
    HSV 채도(Saturation) 채널로 H&E tissue mask 생성.
    H&E 흰 배경은 채도가 매우 낮고, 염색된 조직은 채도가 높은 점을 이용.
    """
    w, h = slide.dimensions
    thumb = slide.get_thumbnail((w // THUMB_DOWNSAMPLE, h // THUMB_DOWNSAMPLE))
    thumb_np = np.array(thumb.convert("RGB"))

    hsv = cv2.cvtColor(thumb_np, cv2.COLOR_RGB2HSV)
    sat = hsv[:, :, 1]  # 채도 채널

    # Otsu 임계값으로 자동 분리
    _, mask = cv2.threshold(sat, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    return mask


def extract_patches(svs_path: Path, output_dir: Path) -> int:
    slide = openslide.OpenSlide(str(svs_path))

    raw_mag    = slide.properties.get(openslide.PROPERTY_NAME_OBJECTIVE_POWER, "40")
    native_mag = float(str(raw_mag).rstrip("xX "))
    ds_factor  = native_mag / TARGET_MAG
    level      = slide.get_best_level_for_downsample(ds_factor)
    patch_level0 = int(PATCH_SIZE * ds_factor)

    mask              = get_tissue_mask(slide)
    mask_h, mask_w    = mask.shape
    w0, h0            = slide.dimensions

    slide_id = svs_path.stem
    save_dir = output_dir / slide_id
    save_dir.mkdir(parents=True, exist_ok=True)

    count = 0
    for y in range(0, h0 - patch_level0, patch_level0):
        for x in range(0, w0 - patch_level0, patch_level0):
            mx1 = int(x / w0 * mask_w)
            my1 = int(y / h0 * mask_h)
            mx2 = int((x + patch_level0) / w0 * mask_w)
            my2 = int((y + patch_level0) / h0 * mask_h)
            region = mask[my1:my2, mx1:mx2]

            if region.size == 0 or region.mean() / 255 < TISSUE_THRESHOLD:
                continue

            patch = slide.read_region((x, y), level, (PATCH_SIZE, PATCH_SIZE))
            patch.convert("RGB").save(save_dir / f"{x}_{y}.png")
            count += 1

    slide.close()
    return count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wsi_dir",    required=True, help="H&E SVS 파일들이 있는 폴더")
    parser.add_argument("--output_dir", required=True, help="patch 저장 폴더")
    args = parser.parse_args()

    svs_files = list(Path(args.wsi_dir).glob("*.svs"))
    print(f"총 {len(svs_files)}개 SVS 파일 발견")

    for svs_path in tqdm(svs_files):
        n = extract_patches(svs_path, Path(args.output_dir))
        print(f"  {svs_path.name}: {n}개 patch 추출")


if __name__ == "__main__":
    main()
