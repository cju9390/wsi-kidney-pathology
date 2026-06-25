"""
WSI → DINO H&E backbone 특징 직접 추출 (패치 이미지 저장 없음).

05b_extract_features_phikon_wsi.py의 DINO 버전.
01_extract_patches_he.py와 동일한 tissue masking 로직 사용.

사용법:
  python src/05c_extract_features_dino_wsi.py \
    --wsi_dir wsi_kpmp \
    --backbone_ckpt checkpoints_he/dino_backbone_ep90.pt \
    --feature_dir features_kpmp_he_ep90 \
    [--batch_size 256]
"""
import argparse
import os
from pathlib import Path

import cv2
import numpy as np
import torch
import timm
import openslide
from PIL import Image
from torchvision import transforms
from tqdm import tqdm

PATCH_SIZE       = 256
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
    """WSI에서 tissue 패치를 (PIL.Image, x, y) 로 yield."""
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

    patches = []
    patch_coords = []
    for x, y in coords:
        patch = slide.read_region((x, y), level, (PATCH_SIZE, PATCH_SIZE))
        patches.append(patch.convert("RGB").resize((224, 224)))
        patch_coords.append((x, y))

    slide.close()
    return patches, patch_coords


@torch.no_grad()
def extract_wsi_features(backbone, svs_path: Path, device,
                         batch_size: int = 256) -> tuple[torch.Tensor, np.ndarray]:
    patches, coords = iter_tissue_patches(svs_path)
    if not patches:
        return torch.zeros(0, 384), np.zeros((0, 2), dtype=np.int32)

    feats = []
    for i in range(0, len(patches), batch_size):
        batch_imgs = patches[i:i + batch_size]
        tensors = torch.stack([NORMALIZE(TO_TENSOR(img)) for img in batch_imgs])
        feats.append(backbone(tensors.to(device)).cpu())

    feat_tensor = torch.cat(feats, dim=0)
    coords_arr  = np.array(coords, dtype=np.int32)
    return feat_tensor, coords_arr


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wsi_dir",      required=True, help="H&E SVS 파일 폴더")
    parser.add_argument("--backbone_ckpt", required=True, help="DINO backbone .pt 파일")
    parser.add_argument("--feature_dir",  required=True, help="특징 저장 폴더")
    parser.add_argument("--batch_size",   type=int, default=256)
    args = parser.parse_args()

    os.makedirs(args.feature_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"device: {device}")

    backbone = timm.create_model(
        "vit_small_patch16_224", pretrained=False, num_classes=0, dynamic_img_size=True
    )
    state = torch.load(args.backbone_ckpt, map_location="cpu", weights_only=False)
    backbone.load_state_dict(state)
    backbone.eval().to(device)
    print(f"DINO backbone 로드: {args.backbone_ckpt}  (384-dim)")

    svs_files = sorted(Path(args.wsi_dir).glob("*.svs"))
    print(f"총 {len(svs_files)}개 SVS")

    for i, svs_path in enumerate(tqdm(svs_files), 1):
        slide_id = svs_path.stem
        out_pt    = Path(args.feature_dir) / f"{slide_id}.pt"
        out_coord = Path(args.feature_dir) / f"{slide_id}.coords.npy"

        if out_pt.exists() and out_coord.exists():
            print(f"[{i}/{len(svs_files)}] SKIP {slide_id}", flush=True)
            continue

        feats, coords = extract_wsi_features(backbone, svs_path, device, args.batch_size)
        torch.save(feats, out_pt)
        np.save(out_coord, coords)
        print(f"[{i}/{len(svs_files)}] {slide_id}: {feats.shape}", flush=True)

    print("완료")


if __name__ == "__main__":
    main()
