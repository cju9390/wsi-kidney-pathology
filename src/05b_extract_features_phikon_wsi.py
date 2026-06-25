"""
WSI → phikon-v2 특징 직접 추출 (패치 이미지 저장 없음).

패치 디렉토리가 없어도 SVS 파일만 있으면 동작.
01_extract_patches_he.py 와 동일한 tissue masking 로직 사용.

사용법:
  # H&E
  python src/05b_extract_features_phikon_wsi.py \
    --wsi_dir wsi_files_he \
    --feature_dir features_phikon_512_he

  # MT (Masson's Trichrome)
  python src/05b_extract_features_phikon_wsi.py \
    --wsi_dir wsi_files_mt \
    --feature_dir features_phikon_512_mt
"""
import argparse
import os
from pathlib import Path

import cv2
import numpy as np
import torch
import openslide
from PIL import Image
from transformers import AutoModel
from torchvision import transforms
from tqdm import tqdm

PATCH_SIZE       = 512
TARGET_MAG       = 20.0
TISSUE_THRESHOLD = 0.5
THUMB_DOWNSAMPLE = 32
NORMALIZE = transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225))
TO_TENSOR = transforms.ToTensor()


def get_tissue_mask(slide: openslide.OpenSlide) -> np.ndarray:
    w, h = slide.dimensions
    thumb = slide.get_thumbnail((w // THUMB_DOWNSAMPLE, h // THUMB_DOWNSAMPLE))
    thumb_np = np.array(thumb.convert("RGB"))
    hsv = cv2.cvtColor(thumb_np, cv2.COLOR_RGB2HSV)
    sat = hsv[:, :, 1]
    _, mask = cv2.threshold(sat, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    return mask


def iter_tissue_patches(svs_path: Path):
    """WSI에서 tissue 패치를 PIL.Image 로 yield."""
    slide = openslide.OpenSlide(str(svs_path))
    raw_mag    = slide.properties.get(openslide.PROPERTY_NAME_OBJECTIVE_POWER, "40")
    native_mag = float(str(raw_mag).rstrip("xX "))
    ds_factor  = native_mag / TARGET_MAG
    level      = slide.get_best_level_for_downsample(ds_factor)
    patch_l0   = int(PATCH_SIZE * ds_factor)

    mask           = get_tissue_mask(slide)
    mask_h, mask_w = mask.shape
    w0, h0         = slide.dimensions

    coords = []
    for y in range(0, h0 - patch_l0, patch_l0):
        for x in range(0, w0 - patch_l0, patch_l0):
            mx1 = int(x / w0 * mask_w)
            my1 = int(y / h0 * mask_h)
            mx2 = int((x + patch_l0) / w0 * mask_w)
            my2 = int((y + patch_l0) / h0 * mask_h)
            region = mask[my1:my2, mx1:mx2]
            if region.size > 0 and region.mean() / 255 >= TISSUE_THRESHOLD:
                coords.append((x, y))

    for x, y in coords:
        patch = slide.read_region((x, y), level, (PATCH_SIZE, PATCH_SIZE))
        yield patch.convert("RGB").resize((224, 224))

    slide.close()


@torch.no_grad()
def extract_wsi_features(model, svs_path: Path, device, batch_size: int = 64) -> torch.Tensor:
    patches = list(iter_tissue_patches(svs_path))
    if not patches:
        return torch.zeros(0, 1024)

    feats = []
    for i in range(0, len(patches), batch_size):
        batch_imgs = patches[i:i + batch_size]
        tensors = torch.stack([NORMALIZE(TO_TENSOR(img)) for img in batch_imgs])
        out = model(pixel_values=tensors.to(device))
        feats.append(out.last_hidden_state[:, 0, :].cpu())  # CLS [B, 1024]

    return torch.cat(feats, dim=0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wsi_dir",     required=True, help="H&E SVS 파일 폴더")
    parser.add_argument("--feature_dir", required=True, help="특징 저장 폴더")
    parser.add_argument("--batch_size",  type=int, default=64)
    args = parser.parse_args()

    os.makedirs(args.feature_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"device: {device}")

    print("phikon-v2 로드 중...")
    model = AutoModel.from_pretrained("owkin/phikon-v2")
    model.eval().to(device)
    print("모델 로드 완료 (1024-dim)")

    svs_files = sorted(Path(args.wsi_dir).glob("*.svs"))
    print(f"총 {len(svs_files)}개 SVS")

    for i, svs_path in enumerate(tqdm(svs_files), 1):
        slide_id = svs_path.stem
        out_path = Path(args.feature_dir) / f"{slide_id}.pt"
        if out_path.exists():
            print(f"[{i}/{len(svs_files)}] SKIP {slide_id}", flush=True)
            continue

        try:
            feats = extract_wsi_features(model, svs_path, device, args.batch_size)
        except Exception as e:
            print(f"[{i}/{len(svs_files)}] ERROR {slide_id}: {e}", flush=True)
            continue
        torch.save(feats, out_path)
        print(f"[{i}/{len(svs_files)}] {slide_id}: {feats.shape}", flush=True)

    print("완료")


if __name__ == "__main__":
    main()
