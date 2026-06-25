"""
SVS 파일에서 tissue patch를 추출합니다.
출력: output_dir/{slide_id}/{x}_{y}.jpg
"""
import argparse
import os
from pathlib import Path

import cv2
import numpy as np
import openslide
from tqdm import tqdm

PATCH_SIZE = 256
TARGET_MAG = 20.0
TISSUE_THRESHOLD = 0.5
THUMB_DOWNSAMPLE = 32


def get_tissue_mask(slide: openslide.OpenSlide) -> np.ndarray:
    w, h = slide.dimensions
    thumb = slide.get_thumbnail((w // THUMB_DOWNSAMPLE, h // THUMB_DOWNSAMPLE))
    thumb_np = np.array(thumb.convert("RGB"))

    gray = cv2.cvtColor(thumb_np, cv2.COLOR_RGB2GRAY)
    _, mask = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    return mask


def extract_patches(svs_path: Path, output_dir: Path):
    slide = openslide.OpenSlide(str(svs_path))

    native_mag = float(slide.properties.get(openslide.PROPERTY_NAME_OBJECTIVE_POWER, 40))
    ds_factor = native_mag / TARGET_MAG
    level = slide.get_best_level_for_downsample(ds_factor)
    patch_level0 = int(PATCH_SIZE * ds_factor)  # patch size in level-0 coords

    mask = get_tissue_mask(slide)
    mask_h, mask_w = mask.shape
    w0, h0 = slide.dimensions

    slide_id = svs_path.stem
    save_dir = output_dir / slide_id
    save_dir.mkdir(parents=True, exist_ok=True)

    count = 0
    for y in range(0, h0 - patch_level0, patch_level0):
        for x in range(0, w0 - patch_level0, patch_level0):
            # mask 좌표로 변환
            mx1 = int(x / w0 * mask_w)
            my1 = int(y / h0 * mask_h)
            mx2 = int((x + patch_level0) / w0 * mask_w)
            my2 = int((y + patch_level0) / h0 * mask_h)
            region = mask[my1:my2, mx1:mx2]

            if region.size == 0 or region.mean() / 255 < TISSUE_THRESHOLD:
                continue

            patch = slide.read_region((x, y), level, (PATCH_SIZE, PATCH_SIZE))
            patch.convert("RGB").save(save_dir / f"{x}_{y}.jpg", quality=90)
            count += 1

    slide.close()
    return count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wsi_dir", required=True, help="SVS 파일들이 있는 폴더")
    parser.add_argument("--output_dir", required=True, help="patch 저장 폴더")
    args = parser.parse_args()

    svs_files = list(Path(args.wsi_dir).glob("*.svs"))
    print(f"총 {len(svs_files)}개 SVS 파일 발견")

    for svs_path in tqdm(svs_files):
        n = extract_patches(svs_path, Path(args.output_dir))
        print(f"  {svs_path.name}: {n}개 patch 추출")


if __name__ == "__main__":
    main()
