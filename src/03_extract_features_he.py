"""
DINO pretrain된 backbone으로 H&E slide의 patch feature를 추출합니다.
출력: feature_dir/{slide_id}.pt  (shape: [N, D])

MT 버전(03_extract_features.py)과의 차이:
  - .jpg 및 .png 패치 모두 지원
  - torch.load weights_only=False 적용
  - --stain_norm 옵션으로 Macenko stain normalization 적용 가능
"""
import argparse
import os
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from PIL import Image, PngImagePlugin
import timm
from tqdm import tqdm

PngImagePlugin.MAX_TEXT_CHUNK = 100 * 1024 * 1024

NORMALIZE = transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225))
TO_TENSOR = transforms.ToTensor()


def build_macenko_normalizer(ref_patch_path: str):
    from torchstain import normalizers
    normalizer = normalizers.MacenkoNormalizer(backend='torch')
    ref = Image.open(ref_patch_path).convert("RGB")
    ref_t = (TO_TENSOR(ref) * 255).to(torch.uint8)
    normalizer.fit(ref_t)
    print(f"Macenko normalizer fitted: {ref_patch_path}", flush=True)
    return normalizer


def apply_macenko(normalizer, pil_img):
    t = (TO_TENSOR(pil_img) * 255).to(torch.uint8)
    try:
        norm, _, _ = normalizer.normalize(t, stains=True)
        norm = norm.float() / 255.0
        if norm.dim() == 3 and norm.shape[0] != 3:
            norm = norm.permute(2, 0, 1)
        return norm.clamp(0, 1)
    except Exception:
        return TO_TENSOR(pil_img)


class SlideDataset(Dataset):
    def __init__(self, slide_dir: Path, normalizer=None):
        self.paths = (list(slide_dir.rglob("*.jpg"))
                      + list(slide_dir.rglob("*.png")))
        self.normalizer = normalizer

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, idx):
        img = Image.open(self.paths[idx]).convert("RGB").resize((224, 224))
        if self.normalizer is not None:
            tensor = apply_macenko(self.normalizer, img)
        else:
            tensor = TO_TENSOR(transforms.CenterCrop(224)(img))
        return NORMALIZE(tensor), str(self.paths[idx])


@torch.no_grad()
def extract_slide_features(backbone, slide_dir: Path, device,
                            normalizer=None, batch_size: int = 256) -> torch.Tensor:
    dataset = SlideDataset(slide_dir, normalizer=normalizer)
    loader  = DataLoader(dataset, batch_size=batch_size,
                         num_workers=0 if normalizer else 4,
                         pin_memory=True, shuffle=False)
    feats = []
    for imgs, _ in loader:
        feats.append(backbone(imgs.to(device)).cpu())
    return torch.cat(feats, dim=0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--patch_dir",     required=True)
    parser.add_argument("--backbone_ckpt", required=True)
    parser.add_argument("--feature_dir",   required=True)
    parser.add_argument("--arch",          default="vit_small_patch16_224")
    parser.add_argument("--batch_size",    type=int, default=256)
    parser.add_argument("--stain_norm",    action="store_true", help="Macenko stain normalization 적용")
    parser.add_argument("--ref_patch",     default=None, help="Macenko 기준 패치 경로")
    args = parser.parse_args()

    os.makedirs(args.feature_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    is_vit       = "vit" in args.arch.lower()
    extra_kwargs = {"dynamic_img_size": True} if is_vit else {}
    backbone = timm.create_model(args.arch, pretrained=False,
                                 num_classes=0, **extra_kwargs)
    state = torch.load(args.backbone_ckpt, map_location="cpu", weights_only=False)
    backbone.load_state_dict(state)
    backbone.eval().to(device)

    normalizer = None
    if args.stain_norm:
        ref = args.ref_patch or str(next(Path(args.patch_dir).rglob("*.png")))
        normalizer = build_macenko_normalizer(ref)
        print("Stain normalization: ON", flush=True)

    slide_dirs = sorted([d for d in Path(args.patch_dir).iterdir() if d.is_dir()])
    print(f"총 {len(slide_dirs)}개 slide 처리")

    total = len(slide_dirs)
    for i, slide_dir in enumerate(slide_dirs, 1):
        out_path = Path(args.feature_dir) / f"{slide_dir.name}.pt"
        if out_path.exists():
            print(f"[{i}/{total}] SKIP {slide_dir.name}", flush=True)
            continue
        feats = extract_slide_features(backbone, slide_dir, device,
                                       normalizer=normalizer, batch_size=args.batch_size)
        torch.save(feats, out_path)
        print(f"[{i}/{total}] DONE {slide_dir.name}: {feats.shape}", flush=True)


if __name__ == "__main__":
    main()
