"""
DINO self-supervised pretraining on H&E WSI patches — H&E 최적화 버전

기존 대비 개선사항:
  - StainAugmentation : OD 공간 H&E 염색 행렬 교란 (슬라이드 간 편차 대응)
  - RandomRotation90  : 조직 방향 불변성 학습 (0/90/180/270도)
  - AMP               : 자동 혼합 정밀도, 메모리 절반·속도 ~2배
  - gradient accum    : 유효 배치 크기 확대 (batch_size × accum_steps)
  - weight decay schedule: 0.04 → 0.4 (원논문 방식)
  - gradient checkpointing: ViT 메모리 절약
  - teacher_temp warmup 에포크 50에 맞게 조정 (30 → 10)
"""
import argparse
import io
import os
import random
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.amp import GradScaler, autocast
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from torchvision.transforms import InterpolationMode
import torchvision.transforms.functional as TF
from PIL import Image, PngImagePlugin
import timm
from tqdm import tqdm

PngImagePlugin.MAX_TEXT_CHUNK = 100 * 1024 * 1024


# ─── H&E 특화 Augmentation ───────────────────────────────────────────────────

_HE_REF = torch.tensor([
    [0.5626, 0.2159],
    [0.7201, 0.8012],
    [0.4062, 0.5581],
], dtype=torch.float32)

_NORM_MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
_NORM_STD  = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)


def gaussian_blur_gpu(x: torch.Tensor, kernel_size: int, p: float = 1.0) -> torch.Tensor:
    if p < 1.0 and random.random() > p:
        return x
    sigma = random.uniform(0.1, 2.0)
    return TF.gaussian_blur(x, kernel_size=[kernel_size, kernel_size], sigma=[sigma, sigma])


def stain_aug_batch(x: torch.Tensor, sigma: float = 0.05, p: float = 0.3) -> torch.Tensor:
    """GPU StainAug: ImageNet-normalized [B,3,H,W] → same shape."""
    if random.random() > p:
        return x
    device = x.device
    mean = _NORM_MEAN.to(device)
    std  = _NORM_STD.to(device)
    img  = (x * std + mean).clamp(1e-6, 1.0)
    B, C, H, W = img.shape
    OD = -torch.log(img)

    alpha = (1 - sigma) + torch.rand(1, 2, device=device) * 2 * sigma
    beta  = -sigma      + torch.rand(1, 2, device=device) * 2 * sigma
    he = _HE_REF.to(device) * alpha + beta
    he = he / (he.norm(dim=0, keepdim=True) + 1e-8)

    pinv_he = torch.linalg.pinv(he)                        # [2, 3]
    OD_flat = OD.view(B, 3, H * W)                        # [B, 3, N]
    conc    = pinv_he.unsqueeze(0) @ OD_flat               # [B, 2, N]
    img_out = torch.exp(-(he.unsqueeze(0) @ conc))         # [B, 3, N]
    img_out = img_out.view(B, 3, H, W).clamp(1e-6, 1.0)
    return (img_out - mean) / std


class RandomRotation90:
    """조직 슬라이드는 방향이 없으므로 90도 단위 회전으로 방향 불변성 학습."""
    def __call__(self, img: Image.Image) -> Image.Image:
        angle = random.choice([0, 90, 180, 270])
        return img.rotate(angle) if angle else img


class MultiCropAugHE:
    """
    H&E DINO multi-crop:
      global1 — StainAug(p=0.3) + Rotation90 + GaussianBlur 항상
      global2 — StainAug(p=0.3) + Rotation90 + GaussianBlur 드물게 + Solarize
      local   — Rotation90 + GaussianBlur 50% (StainAug 제외, CPU 부하 절감)
    """
    def __init__(self, n_local=4, local_size=96, global_size=224):
        rot90        = RandomRotation90()
        color_jitter = transforms.ColorJitter(0.4, 0.4, 0.2, 0.15)
        normalize    = transforms.Normalize((0.485, 0.456, 0.406),
                                            (0.229, 0.224, 0.225))

        def global_base(size, scale):
            return [
                transforms.Lambda(rot90),
                transforms.RandomResizedCrop(size, scale=scale,
                                             interpolation=InterpolationMode.BICUBIC),
                transforms.RandomHorizontalFlip(),
                transforms.RandomVerticalFlip(),
                transforms.RandomApply([color_jitter], p=0.8),
                transforms.RandomGrayscale(p=0.2),
            ]

        def local_base(size, scale):
            return [
                transforms.Lambda(rot90),
                transforms.RandomResizedCrop(size, scale=scale,
                                             interpolation=InterpolationMode.BICUBIC),
                transforms.RandomHorizontalFlip(),
                transforms.RandomVerticalFlip(),
                transforms.RandomApply([color_jitter], p=0.8),
                transforms.RandomGrayscale(p=0.2),
            ]

        self.global_aug1 = transforms.Compose(
            global_base(global_size, (0.4, 1.0)) + [transforms.ToTensor(), normalize]
        )

        self.global_aug2 = transforms.Compose(
            global_base(global_size, (0.4, 1.0)) + [
                transforms.RandomSolarize(threshold=128, p=0.2),
                transforms.ToTensor(),
                normalize,
            ]
        )

        self.local_aug = transforms.Compose(
            local_base(local_size, (0.05, 0.4)) + [transforms.ToTensor(), normalize]
        )

        self.n_local = n_local

    def __call__(self, img):
        crops  = [self.global_aug1(img), self.global_aug2(img)]
        crops += [self.local_aug(img) for _ in range(self.n_local)]
        return crops


class PatchDataset(Dataset):
    def __init__(self, patch_dir, transform):
        root = Path(patch_dir)
        self.paths = list(root.rglob("*.jpg")) + list(root.rglob("*.png"))
        self.transform = transform

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, idx):
        img = Image.open(self.paths[idx]).convert("RGB")
        return self.transform(img)


# ─── DINO Head ───────────────────────────────────────────────────────────────

class DINOHead(nn.Module):
    def __init__(self, in_dim, out_dim=65536, hidden_dim=2048, bottleneck_dim=256):
        super().__init__()
        self.mlp = nn.Sequential(
            nn.Linear(in_dim, hidden_dim),
            nn.GELU(),
            nn.Linear(hidden_dim, hidden_dim),
            nn.GELU(),
            nn.Linear(hidden_dim, bottleneck_dim),
        )
        self.last_layer = nn.utils.weight_norm(
            nn.Linear(bottleneck_dim, out_dim, bias=False))
        self.last_layer.weight_g.data.fill_(1)
        self.last_layer.weight_g.requires_grad = False

    def forward(self, x):
        x = self.mlp(x)
        x = F.normalize(x, dim=-1, p=2)
        return self.last_layer(x)


# ─── DINO Loss ───────────────────────────────────────────────────────────────

class DINOLoss(nn.Module):
    def __init__(self, out_dim, n_crops, warmup_teacher_temp=0.04,
                 teacher_temp=0.04, warmup_epochs=10, n_epochs=50,
                 center_momentum=0.9, student_temp=0.1):
        super().__init__()
        self.n_crops = n_crops
        self.student_temp = student_temp
        self.register_buffer("center", torch.zeros(1, out_dim))
        self.center_momentum = center_momentum

        temps = np.concatenate([
            np.linspace(warmup_teacher_temp, teacher_temp, warmup_epochs),
            np.full(n_epochs - warmup_epochs, teacher_temp),
        ])
        self.register_buffer("teacher_temps", torch.FloatTensor(temps))

    def forward(self, student_out, teacher_out, epoch):
        t_temp = self.teacher_temps[min(epoch, len(self.teacher_temps) - 1)].item()

        teacher_probs = [
            F.softmax((t - self.center) / t_temp, dim=-1).detach()
            for t in teacher_out
        ]

        loss = 0.0
        n = 0
        for i, s in enumerate(student_out):
            s_log = F.log_softmax(s / self.student_temp, dim=-1)
            for j, t in enumerate(teacher_probs):
                if i == j:
                    continue
                loss -= (t * s_log).sum(dim=-1).mean()
                n += 1

        loss /= n
        self._update_center(torch.stack(teacher_out).mean(0))
        return loss

    @torch.no_grad()
    def _update_center(self, teacher_out):
        batch_center = teacher_out.mean(dim=0, keepdim=True)
        self.center = (self.center * self.center_momentum
                       + batch_center * (1 - self.center_momentum))


# ─── Schedules & EMA ─────────────────────────────────────────────────────────

def update_teacher(student, teacher, momentum):
    with torch.no_grad():
        for sp, tp in zip(student.parameters(), teacher.parameters()):
            tp.data.mul_(momentum).add_(sp.data * (1 - momentum))


def cosine_schedule(base_value, final_value, n_iters, warmup_iters=0):
    warmup   = np.linspace(0, base_value, warmup_iters) if warmup_iters > 0 else []
    iters    = n_iters - warmup_iters
    schedule = final_value + 0.5 * (base_value - final_value) * (
        1 + np.cos(np.pi * np.arange(iters) / iters)
    )
    return np.concatenate([warmup, schedule])


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--patch_dir",   default="patches_he")
    parser.add_argument("--output_dir",  default="checkpoints_he")
    parser.add_argument("--epochs",      type=int,   default=50)
    parser.add_argument("--batch_size",  type=int,   default=128)
    parser.add_argument("--accum_steps", type=int,   default=2,
                        help="gradient accumulation (유효 배치 = batch_size × accum_steps)")
    parser.add_argument("--lr",          type=float, default=5e-4)
    parser.add_argument("--arch",        default="vit_small_patch16_224")
    parser.add_argument("--out_dim",     type=int,   default=65536)
    parser.add_argument("--n_local",     type=int,   default=6)
    parser.add_argument("--student_temp",type=float, default=0.1)
    parser.add_argument("--num_workers", type=int,   default=4)
    parser.add_argument("--save_every",  type=int,   default=5)
    parser.add_argument("--resume",      default=None)
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")
    print(f"유효 배치 크기: {args.batch_size * args.accum_steps}")

    n_crops = 2 + args.n_local
    aug     = MultiCropAugHE(n_local=args.n_local)
    dataset = PatchDataset(args.patch_dir, aug)
    loader  = DataLoader(dataset, batch_size=args.batch_size, shuffle=True,
                         num_workers=args.num_workers, pin_memory=True, drop_last=True,
                         persistent_workers=True, prefetch_factor=4)

    is_vit       = "vit" in args.arch.lower()
    extra_kwargs = {"dynamic_img_size": True} if is_vit else {}

    student_backbone = timm.create_model(args.arch, pretrained=False,
                                         num_classes=0, **extra_kwargs)
    teacher_backbone = timm.create_model(args.arch, pretrained=False,
                                         num_classes=0, **extra_kwargs)

    if is_vit and hasattr(student_backbone, "set_grad_checkpointing"):
        student_backbone.set_grad_checkpointing(True)

    embed_dim    = student_backbone.num_features
    student_head = DINOHead(embed_dim, args.out_dim)
    teacher_head = DINOHead(embed_dim, args.out_dim)

    student = nn.Sequential(student_backbone, student_head).to(device)
    teacher = nn.Sequential(teacher_backbone, teacher_head).to(device)

    teacher.load_state_dict(student.state_dict())
    for p in teacher.parameters():
        p.requires_grad = False

    dino_loss = DINOLoss(args.out_dim, n_crops, n_epochs=args.epochs,
                         student_temp=args.student_temp).to(device)
    optimizer = torch.optim.AdamW(student.parameters(), lr=args.lr, weight_decay=0.04)
    scaler    = GradScaler("cuda")

    # 스케줄은 optimizer step 기준
    steps_per_epoch = len(loader) // args.accum_steps
    n_iters         = steps_per_epoch * args.epochs
    warmup_iters    = steps_per_epoch * 10
    lr_schedule       = cosine_schedule(args.lr, 1e-6,  n_iters, warmup_iters)
    wd_schedule       = cosine_schedule(0.04,    0.4,   n_iters)
    momentum_schedule = cosine_schedule(0.996,   1.0,   n_iters)

    start_epoch = 0
    global_step = 0

    if args.resume:
        print(f"체크포인트 로드: {args.resume}")
        ckpt = torch.load(args.resume, map_location=device, weights_only=False)
        student.load_state_dict(ckpt["student"])
        teacher.load_state_dict(ckpt["teacher"])
        optimizer.load_state_dict(ckpt["optimizer"])
        try:
            dino_loss.load_state_dict(ckpt["dino_loss"])
        except RuntimeError:
            dino_loss.center.copy_(ckpt["dino_loss"]["center"])
            print("teacher_temps 크기 불일치 → center만 복원", flush=True)
        start_epoch = ckpt["epoch"]
        global_step = start_epoch * steps_per_epoch
        print(f"에포크 {start_epoch}부터 재개")

    for epoch in range(start_epoch, args.epochs):
        student.train()
        total_loss = 0.0
        optimizer.zero_grad()

        for step, batch in enumerate(tqdm(loader, desc=f"Epoch {epoch+1}/{args.epochs}")):
            crops = [c.to(device, non_blocking=True) for c in batch]
            crops[0] = gaussian_blur_gpu(stain_aug_batch(crops[0]), kernel_size=23, p=1.0)
            crops[1] = gaussian_blur_gpu(stain_aug_batch(crops[1]), kernel_size=23, p=0.1)
            for i in range(2, len(crops)):
                crops[i] = gaussian_blur_gpu(crops[i], kernel_size=11, p=0.5)

            with autocast("cuda"):
                B = crops[0].shape[0]
                global_cat = torch.cat([crops[0], crops[1]], dim=0)
                local_cat  = torch.cat(crops[2:], dim=0)
                s_global = student(global_cat)
                s_local  = student(local_cat)
                student_out = list(s_global.chunk(2)) + list(s_local.chunk(args.n_local))
                with torch.no_grad():
                    t_out = teacher(global_cat)
                    teacher_out = list(t_out.chunk(2))
                loss = dino_loss(student_out, teacher_out, epoch) / args.accum_steps

            scaler.scale(loss).backward()
            total_loss += loss.item() * args.accum_steps

            if (step + 1) % args.accum_steps == 0:
                idx = min(global_step, n_iters - 1)
                for pg in optimizer.param_groups:
                    pg["lr"]           = lr_schedule[idx]
                    pg["weight_decay"] = wd_schedule[idx]

                scaler.unscale_(optimizer)
                nn.utils.clip_grad_norm_(student.parameters(), 3.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad()

                update_teacher(student, teacher, momentum_schedule[idx])
                global_step += 1

        avg_loss = total_loss / len(loader)
        idx = min(global_step - 1, n_iters - 1)
        print(f"Epoch {epoch+1}: loss={avg_loss:.4f}  lr={lr_schedule[idx]:.6f}")

        if (epoch + 1) % args.save_every == 0:
            ckpt = {
                "epoch":     epoch + 1,
                "student":   student.state_dict(),
                "teacher":   teacher.state_dict(),
                "optimizer": optimizer.state_dict(),
                "dino_loss": dino_loss.state_dict(),
            }
            save_path = os.path.join(args.output_dir, f"dino_ep{epoch+1}.pt")
            tmp_path  = save_path + ".tmp"
            buf = io.BytesIO()
            torch.save(ckpt, buf)
            with open(tmp_path, "wb") as f:
                f.write(buf.getvalue())
            os.replace(tmp_path, save_path)
            print(f"  -> 체크포인트 저장: dino_ep{epoch+1}.pt")

    final_path = os.path.join(args.output_dir, "dino_backbone_final.pt")
    tmp_path   = final_path + ".tmp"
    buf = io.BytesIO()
    torch.save(teacher_backbone.state_dict(), buf)
    with open(tmp_path, "wb") as f:
        f.write(buf.getvalue())
    os.replace(tmp_path, final_path)
    print("Pretraining 완료")


if __name__ == "__main__":
    main()
