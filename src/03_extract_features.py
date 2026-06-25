"""
DINO pretrain된 backbone으로 각 slide의 patch feature를 추출합니다.
출력: feature_dir/{slide_id}.pt  (shape: [N, D])
"""
import argparse
import os
from pathlib import Path

import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from PIL import Image, PngImagePlugin
import timm
from tqdm import tqdm

PngImagePlugin.MAX_TEXT_CHUNK = 100 * 1024 * 1024


TRANSFORM = transforms.Compose([
    transforms.Resize(224),
    transforms.ToTensor(),
    transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
])


class SlideDataset(Dataset):
    def __init__(self, slide_dir: Path):
        self.paths = list(slide_dir.rglob("*.jpg")) + list(slide_dir.rglob("*.png"))

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, idx):
        img = Image.open(self.paths[idx]).convert("RGB")
        return TRANSFORM(img), str(self.paths[idx])


@torch.no_grad()
def extract_slide_features(backbone, slide_dir: Path, device, batch_size=256) -> torch.Tensor:
    dataset = SlideDataset(slide_dir)
    loader = DataLoader(dataset, batch_size=batch_size, num_workers=4,
                        pin_memory=True, shuffle=False)
    feats = []
    for imgs, _ in loader:
        feats.append(backbone(imgs.to(device)).cpu())
    return torch.cat(feats, dim=0)  # [N, D]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--patch_dir",    required=True, help="01_extract_patches 출력 폴더")
    parser.add_argument("--backbone_ckpt", required=True, help="dino_backbone_final.pt 경로")
    parser.add_argument("--feature_dir",  required=True, help="feature .pt 저장 폴더")
    parser.add_argument("--arch", default="vit_small_patch16_224")
    args = parser.parse_args()

    os.makedirs(args.feature_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    backbone = timm.create_model(args.arch, pretrained=False, num_classes=0)
    state = torch.load(args.backbone_ckpt, map_location="cpu", weights_only=False)
    backbone.load_state_dict(state)
    backbone.eval().to(device)

    slide_dirs = [d for d in Path(args.patch_dir).iterdir() if d.is_dir()]
    print(f"총 {len(slide_dirs)}개 slide 처리")

    total = len(slide_dirs)
    for i, slide_dir in enumerate(slide_dirs, 1):
        out_path = Path(args.feature_dir) / f"{slide_dir.name}.pt"
        if out_path.exists():
            print(f"[{i}/{total}] SKIP {slide_dir.name}", flush=True)
            continue
        feats = extract_slide_features(backbone, slide_dir, device)
        torch.save(feats, out_path)
        print(f"[{i}/{total}] DONE {slide_dir.name}: {feats.shape}", flush=True)


if __name__ == "__main__":
    main()
