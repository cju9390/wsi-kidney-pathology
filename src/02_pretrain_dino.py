"""
DINO self-supervised pretraining on MT-WSI patches.
Reference: Caron et al. "Emerging Properties in Self-Supervised Vision Transformers" (2021)

Usage:
    python 02_pretrain_dino.py --patch_dir /path/to/patches --output_dir ./checkpoints
"""
import argparse
import os
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from torchvision.transforms import InterpolationMode
from PIL import Image
import timm
from tqdm import tqdm


# ─── Augmentation ────────────────────────────────────────────────────────────

class MultiCropAug:
    """DINO multi-crop: 2개의 global crop + n개의 local crop"""
    def __init__(self, n_local=6, local_size=96, global_size=224):
        color_jitter = transforms.ColorJitter(0.4, 0.4, 0.2, 0.1)

        def make_aug(size, scale):
            return transforms.Compose([
                transforms.RandomResizedCrop(size, scale=scale, interpolation=InterpolationMode.BICUBIC),
                transforms.RandomHorizontalFlip(),
                transforms.RandomVerticalFlip(),
                transforms.RandomApply([color_jitter], p=0.8),
                transforms.RandomGrayscale(p=0.2),
                transforms.ToTensor(),
                transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
            ])

        self.global_aug = make_aug(global_size, scale=(0.4, 1.0))
        self.local_aug  = make_aug(local_size,  scale=(0.05, 0.4))
        self.n_local = n_local

    def __call__(self, img):
        crops = [self.global_aug(img), self.global_aug(img)]
        crops += [self.local_aug(img) for _ in range(self.n_local)]
        return crops


class PatchDataset(Dataset):
    def __init__(self, patch_dir, transform):
        self.paths = list(Path(patch_dir).rglob("*.jpg"))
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
        self.last_layer = nn.utils.weight_norm(nn.Linear(bottleneck_dim, out_dim, bias=False))
        self.last_layer.weight_g.data.fill_(1)
        self.last_layer.weight_g.requires_grad = False

    def forward(self, x):
        x = self.mlp(x)
        x = F.normalize(x, dim=-1, p=2)
        return self.last_layer(x)


# ─── DINO Loss ───────────────────────────────────────────────────────────────

class DINOLoss(nn.Module):
    def __init__(self, out_dim, n_crops, warmup_teacher_temp=0.04,
                 teacher_temp=0.04, warmup_epochs=30, n_epochs=100,
                 center_momentum=0.9, student_temp=0.1):
        super().__init__()
        self.n_crops = n_crops
        self.student_temp = student_temp
        self.register_buffer("center", torch.zeros(1, out_dim))
        self.center_momentum = center_momentum

        # teacher temperature schedule
        temps = np.concatenate([
            np.linspace(warmup_teacher_temp, teacher_temp, warmup_epochs),
            np.full(n_epochs - warmup_epochs, teacher_temp),
        ])
        self.register_buffer("teacher_temps", torch.FloatTensor(temps))

    def forward(self, student_out, teacher_out, epoch):
        t_temp = self.teacher_temps[epoch].item()
        s_temp = self.student_temp

        # teacher_out: list of 2 tensors [B, out_dim]
        teacher_probs = [
            F.softmax((t - self.center) / t_temp, dim=-1).detach()
            for t in teacher_out
        ]

        loss = 0.0
        n = 0
        for i, s in enumerate(student_out):
            s_log = F.log_softmax(s / s_temp, dim=-1)
            for j, t in enumerate(teacher_probs):
                if i == j:  # same view skip
                    continue
                loss -= (t * s_log).sum(dim=-1).mean()
                n += 1

        loss /= n
        self._update_center(torch.stack(teacher_out).mean(0))
        return loss

    @torch.no_grad()
    def _update_center(self, teacher_out):
        batch_center = teacher_out.mean(dim=0, keepdim=True)
        self.center = self.center * self.center_momentum + batch_center * (1 - self.center_momentum)


# ─── EMA Teacher Update ──────────────────────────────────────────────────────

def update_teacher(student, teacher, momentum):
    with torch.no_grad():
        for sp, tp in zip(student.parameters(), teacher.parameters()):
            tp.data.mul_(momentum).add_(sp.data * (1 - momentum))


def cosine_schedule(base_value, final_value, n_iters, warmup_iters=0):
    """EMA momentum / lr cosine schedule"""
    warmup = np.linspace(0, base_value, warmup_iters) if warmup_iters > 0 else []
    iters = n_iters - warmup_iters
    schedule = final_value + 0.5 * (base_value - final_value) * (
        1 + np.cos(np.pi * np.arange(iters) / iters)
    )
    return np.concatenate([warmup, schedule])


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--patch_dir",   required=True)
    parser.add_argument("--output_dir",  default="./checkpoints")
    parser.add_argument("--epochs",      type=int, default=100)
    parser.add_argument("--batch_size",  type=int, default=64)
    parser.add_argument("--lr",          type=float, default=5e-4)
    parser.add_argument("--arch",        default="vit_small_patch16_224",
                        help="timm model name (e.g. vit_small_patch16_224, resnet50)")
    parser.add_argument("--out_dim",     type=int, default=65536)
    parser.add_argument("--n_local",     type=int, default=6, help="local crop 개수")
    parser.add_argument("--student_temp", type=float, default=0.1, help="student softmax temperature")
    parser.add_argument("--num_workers", type=int, default=4)
    parser.add_argument("--save_every",  type=int, default=5, help="체크포인트 저장 주기 (에포크)")
    parser.add_argument("--resume",      default=None, help="이어서 학습할 체크포인트 경로 (예: ./checkpoints/dino_ep50.pt)")
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    n_crops = 2 + args.n_local
    aug = MultiCropAug(n_local=args.n_local)
    dataset = PatchDataset(args.patch_dir, aug)
    if len(dataset) == 0:
        raise RuntimeError(f"패치 파일(.jpg)이 없습니다: {args.patch_dir}")
    print(f"패치 수: {len(dataset)}")
    loader = DataLoader(dataset, batch_size=args.batch_size, shuffle=True,
                        num_workers=args.num_workers, pin_memory=True, drop_last=True)

    # Student & Teacher 동일 아키텍처, teacher는 EMA
    is_vit = "vit" in args.arch.lower()
    extra_kwargs = {"dynamic_img_size": True} if is_vit else {}
    student_backbone = timm.create_model(args.arch, pretrained=False, num_classes=0, **extra_kwargs)
    teacher_backbone = timm.create_model(args.arch, pretrained=False, num_classes=0, **extra_kwargs)
    embed_dim = student_backbone.num_features

    student_head = DINOHead(embed_dim, args.out_dim)
    teacher_head = DINOHead(embed_dim, args.out_dim)

    student = nn.Sequential(student_backbone, student_head).to(device)
    teacher = nn.Sequential(teacher_backbone, teacher_head).to(device)

    # Teacher는 gradient 없음, student weights로 초기화
    teacher.load_state_dict(student.state_dict())
    for p in teacher.parameters():
        p.requires_grad = False

    dino_loss = DINOLoss(args.out_dim, n_crops, n_epochs=args.epochs,
                         student_temp=args.student_temp).to(device)

    optimizer = torch.optim.AdamW(student.parameters(), lr=args.lr, weight_decay=0.04)

    n_iters = len(loader) * args.epochs
    warmup_iters = len(loader) * 10
    lr_schedule = cosine_schedule(args.lr, 1e-6, n_iters, warmup_iters)
    # EMA momentum: 0.996 → 1.0
    momentum_schedule = cosine_schedule(0.996, 1.0, n_iters)

    start_epoch = 0
    global_step = 0

    if args.resume:
        print(f"체크포인트 로드: {args.resume}")
        ckpt = torch.load(args.resume, map_location=device, weights_only=False)
        student.load_state_dict(ckpt["student"])
        teacher.load_state_dict(ckpt["teacher"])
        optimizer.load_state_dict(ckpt["optimizer"])
        if "dino_loss" in ckpt:
            try:
                dino_loss.load_state_dict(ckpt["dino_loss"])
            except RuntimeError:
                # epochs 수 변경 시 teacher_temps 버퍼 크기 불일치 → center만 복원
                dino_loss.center.copy_(ckpt["dino_loss"]["center"])
                print("  경고: teacher_temps 크기 불일치(epoch 수 변경) — center buffer만 복원됩니다")
        else:
            print("  경고: 체크포인트에 dino_loss 없음 — center buffer는 0으로 초기화됩니다")
        start_epoch = ckpt["epoch"]
        global_step = start_epoch * len(loader)
        print(f"에포크 {start_epoch}부터 재개")

    for epoch in range(start_epoch, args.epochs):
        student.train()
        total_loss = 0.0

        for batch in tqdm(loader, desc=f"Epoch {epoch+1}/{args.epochs}"):
            # batch: list of n_crops tensors, each (B, 3, H, W)
            crops = [c.to(device) for c in batch]

            # lr update (범위 초과 방지)
            step_idx = min(global_step, len(lr_schedule) - 1)
            for pg in optimizer.param_groups:
                pg["lr"] = lr_schedule[step_idx]

            # forward: student는 모든 crop, teacher는 global 2개만
            student_out = [student(c) for c in crops]
            with torch.no_grad():
                teacher_out = [teacher(crops[0]), teacher(crops[1])]

            loss = dino_loss(student_out, teacher_out, epoch)

            optimizer.zero_grad()
            loss.backward()
            # gradient clip
            nn.utils.clip_grad_norm_(student.parameters(), 3.0)
            optimizer.step()

            # EMA teacher update
            update_teacher(student, teacher, momentum_schedule[min(global_step, len(momentum_schedule) - 1)])
            global_step += 1
            total_loss += loss.item()

        avg_loss = total_loss / len(loader)
        print(f"Epoch {epoch+1}: loss={avg_loss:.4f}")

        if (epoch + 1) % args.save_every == 0:
            ckpt = {
                "epoch": epoch + 1,
                "student": student.state_dict(),
                "teacher": teacher.state_dict(),
                "optimizer": optimizer.state_dict(),
                "dino_loss": dino_loss.state_dict(),
            }
            torch.save(ckpt, os.path.join(args.output_dir, f"dino_ep{epoch+1}.pt"))
            print(f"  -> 체크포인트 저장: dino_ep{epoch+1}.pt")

    # backbone만 저장 (feature extraction에 사용)
    torch.save(teacher_backbone.state_dict(),
               os.path.join(args.output_dir, "dino_backbone_final.pt"))
    print("Pretraining 완료")


if __name__ == "__main__":
    main()
