"""
저장된 패치 이미지 → phikon-v2 특징 추출 + coords.npy 저장.

패치 파일명: {x}_{y}.jpg (또는 .png)
출력:
  feature_dir/{slide_id}.pt        [N, 1024]
  feature_dir/{slide_id}.coords.npy [N, 2]  (x, y)

사용법:
  python src/09_extract_features_from_patches.py \
    --patch_dir patches \
    --feature_dir features_kpmp_phikon_mt2 \
    --batch_size 64
"""
import argparse
import re
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from torchvision import transforms
from transformers import AutoModel
from tqdm import tqdm

NORMALIZE = transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225))
TO_TENSOR = transforms.ToTensor()


def load_patch(path: Path) -> torch.Tensor:
    img = Image.open(path).convert("RGB").resize((224, 224))
    return NORMALIZE(TO_TENSOR(img))


def parse_coord(fname: str):
    m = re.match(r"^(\d+)_(\d+)\.(jpg|png)$", fname)
    if m:
        return int(m.group(1)), int(m.group(2))
    return None


@torch.no_grad()
def extract(model, patch_paths: list[Path], device, batch_size: int):
    feats = []
    for i in range(0, len(patch_paths), batch_size):
        batch = patch_paths[i:i + batch_size]
        tensors = torch.stack([load_patch(p) for p in batch]).to(device)
        out = model(pixel_values=tensors)
        feats.append(out.last_hidden_state[:, 0, :].cpu())
    return torch.cat(feats, dim=0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--patch_dir",   required=True)
    parser.add_argument("--feature_dir", required=True)
    parser.add_argument("--batch_size",  type=int, default=64)
    args = parser.parse_args()

    patch_root = Path(args.patch_dir)
    feat_dir   = Path(args.feature_dir)
    feat_dir.mkdir(parents=True, exist_ok=True)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"device: {device}")
    print("phikon-v2 로드 중...")
    model = AutoModel.from_pretrained("owkin/phikon-v2")
    model.eval().to(device)
    print("완료")

    slide_dirs = sorted([d for d in patch_root.iterdir() if d.is_dir()])
    print(f"슬라이드: {len(slide_dirs)}개")

    for slide_dir in tqdm(slide_dirs):
        slide_id = slide_dir.name
        out_feat  = feat_dir / f"{slide_id}.pt"
        out_coord = feat_dir / f"{slide_id}.coords.npy"

        if out_feat.exists() and out_coord.exists():
            continue

        patch_files = sorted([
            p for p in slide_dir.iterdir()
            if p.suffix.lower() in (".jpg", ".png") and parse_coord(p.name)
        ])
        if not patch_files:
            print(f"SKIP {slide_id} (패치 없음)")
            continue

        coords = np.array([parse_coord(p.name) for p in patch_files], dtype=np.int64)
        feats  = extract(model, patch_files, device, args.batch_size)

        torch.save(feats, out_feat)
        np.save(str(out_coord), coords)
        print(f"{slide_id}: {feats.shape}, coords {coords.shape}", flush=True)

    print("완료")


if __name__ == "__main__":
    main()
