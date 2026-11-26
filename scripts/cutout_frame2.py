import os
import json
from collections import deque
import numpy as np
from PIL import Image

BRAIN_DIR = r"C:\Users\TEC FAG\.gemini\antigravity\brain\5801d953-42c2-4c95-a8af-2faf8008564f"
OUT_DIR = os.path.join(BRAIN_DIR, "sprites")
os.makedirs(OUT_DIR, exist_ok=True)

NEW_SPRITES = {
    "tarcisio_andando_2": "tarcisio_walk2_clean_1795703988326.jpg",
    "lucas_andando_2": "lucas_walk2_1795703810435.jpg",
    "tarcisio_trabalhando_2": "tarcisio_working2_1795703725259.jpg",
    "lucas_trabalhando_2": "lucas_working2_1795703731329.jpg",
}

# Exact same scale used for the first 8 sprites (464 / 830 = 0.55903614...) so head & body size stay 100% locked!
LOCKED_SCALE = 464.0 / 830.0
TARGET_SIZE = 512
BASELINE_Y = 512 - 24  # 488


def flood_fill_passable(passable: np.ndarray) -> np.ndarray:
    h, w = passable.shape
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if passable[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if passable[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(1, h - 1):
        if passable[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if passable[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        if y > 0 and not visited[y - 1, x] and passable[y - 1, x]:
            visited[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and not visited[y + 1, x] and passable[y + 1, x]:
            visited[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and not visited[y, x - 1] and passable[y, x - 1]:
            visited[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and not visited[y, x + 1] and passable[y, x + 1]:
            visited[y, x + 1] = True
            q.append((y, x + 1))
    return visited


def dilate_1px(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    out[1:, 1:] |= mask[:-1, :-1]
    out[1:, :-1] |= mask[:-1, 1:]
    out[:-1, 1:] |= mask[1:, :-1]
    out[:-1, :-1] |= mask[1:, 1:]
    return out


def remove_background_clean(img_path: str, is_working_glow: bool = False) -> tuple[Image.Image, tuple[int, int, int, int]]:
    im = Image.open(img_path).convert("RGB")
    rgb = np.array(im, dtype=np.float32)
    h, w, _ = rgb.shape

    corners = np.concatenate([
        rgb[:24, :24].reshape(-1, 3),
        rgb[:24, -24:].reshape(-1, 3),
        rgb[-24:, :24].reshape(-1, 3),
        rgb[-24:, -24:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(corners, axis=0)
    bg_luma = float(np.mean(bg))

    dist = np.linalg.norm(rgb - bg[None, None, :], axis=2)
    luma = np.mean(rgb, axis=2)
    chroma = np.max(rgb, axis=2) - np.min(rgb, axis=2)

    # For working2 frames, laptop cyan glow softly spills onto the exterior grey background above the screen.
    # Exterior cyan-tinted background is very bright (B, G > 210, R > 165, B > R + 4) while the character & laptop
    # are strictly sealed by the thick pure-black outline (luma < 60), so allowing exterior pale cyan spill keeps
    # all interior glow 100% intact while leaving ZERO foggy cyan smudge floating in the exterior alpha!
    passable = dist <= 15.0
    if is_working_glow:
        pale_cyan_bg = (rgb[:, :, 2] >= 205.0) & (rgb[:, :, 1] >= 205.0) & (rgb[:, :, 0] >= 150.0) & (rgb[:, :, 2] >= rgb[:, :, 0] + 4.0) & (luma >= 195.0)
        passable |= pale_cyan_bg

    bg_mask = flood_fill_passable(passable)

    # Clean 1-2px residual fringe strictly adjacent to bg_mask
    for thresh in (22.0, 28.0):
        ring = dilate_1px(bg_mask) & (~bg_mask)
        near_bg = ring & (dist <= thresh) & (chroma <= 22.0) & (luma <= bg_luma + 10.0) & (luma >= bg_luma - 28.0)
        if is_working_glow:
            cyan_fringe = ring & (rgb[:, :, 2] >= 195.0) & (rgb[:, :, 1] >= 195.0) & (rgb[:, :, 0] >= 140.0) & (luma >= 185.0)
            near_bg |= cyan_fringe
        bg_mask |= near_bg

    alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)
    ring1 = dilate_1px(bg_mask) & (~bg_mask)
    ring2 = dilate_1px(bg_mask | ring1) & (~bg_mask) & (~ring1)
    out_rgb = rgb.copy()

    dark_edge1 = ring1 & (luma < bg_luma - 8.0) & (chroma <= 28.0)
    a_est = np.clip((bg_luma - luma) / max(bg_luma - 35.0, 1.0), 0.0, 1.0)
    a_sharp = np.clip((a_est - 0.08) / 0.72, 0.0, 1.0)
    alpha[dark_edge1] = a_sharp[dark_edge1] * 255.0

    semi = dark_edge1 & (a_sharp > 0.05) & (a_sharp < 0.99)
    for c in range(3):
        unmixed = (rgb[:, :, c] - (1.0 - a_sharp) * bg[c]) / np.maximum(a_sharp, 0.15)
        out_rgb[:, :, c] = np.where(semi, np.clip(unmixed, 0.0, 255.0), out_rgb[:, :, c])

    bright_edge1 = ring1 & (luma >= bg_luma - 8.0) & (dist < 42.0)
    alpha[bright_edge1] = np.clip((dist[bright_edge1] - 10.0) / 28.0, 0.35, 1.0) * 255.0

    ring2_light_halo = ring2 & (luma > 130.0) & (luma < bg_luma - 10.0) & (chroma <= 22.0)
    a2 = np.clip((bg_luma - luma) / max(bg_luma - 45.0, 1.0), 0.55, 1.0)
    alpha[ring2_light_halo] = np.minimum(alpha[ring2_light_halo], a2[ring2_light_halo] * 255.0)
    for c in range(3):
        unmixed2 = (rgb[:, :, c] - (1.0 - a2) * bg[c]) / np.maximum(a2, 0.35)
        out_rgb[:, :, c] = np.where(ring2_light_halo, np.clip(unmixed2, 0.0, 255.0), out_rgb[:, :, c])

    rgba = np.dstack([
        np.clip(out_rgb, 0, 255).astype(np.uint8),
        np.clip(alpha, 0, 255).astype(np.uint8),
    ])
    ys, xs = np.where(rgba[:, :, 3] > 20)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return Image.fromarray(rgba, mode="RGBA"), bbox


def main():
    hd_dir = os.path.join(OUT_DIR, "hd")
    os.makedirs(hd_dir, exist_ok=True)

    for name, filename in NEW_SPRITES.items():
        path = os.path.join(BRAIN_DIR, filename)
        is_work = "trabalhando" in name
        rgba, bbox = remove_background_clean(path, is_working_glow=is_work)
        x0, y0, x1, y1 = bbox
        cropped = rgba.crop((x0, y0, x1, y1))
        print(f"{name:24s} bbox={bbox} size={cropped.width}x{cropped.height}")

        nw = max(1, int(round(cropped.width * LOCKED_SCALE)))
        nh = max(1, int(round(cropped.height * LOCKED_SCALE)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

        canvas = Image.new("RGBA", (TARGET_SIZE, TARGET_SIZE), (0, 0, 0, 0))
        px = (TARGET_SIZE - nw) // 2
        py = BASELINE_Y - nh
        canvas.alpha_composite(resized, (px, py))

        out_file = os.path.join(OUT_DIR, f"{name}.png")
        canvas.save(out_file, optimize=True)
        cropped.save(os.path.join(hd_dir, f"{name}_hd.png"), optimize=True)

    # Update manifest.json with full multi-frame animation sequences!
    manifest = {
        "version": 2,
        "style": "The Escapists 2: Pocket Breakout (3D beveled sticker)",
        "canvas": {"width": 512, "height": 512, "baselineY": 488, "anchor": {"x": 0.5, "y": 0.953}},
        "animations": {
            "idle": {"fps": 1, "procedural": "breathing_squash_stretch"},
            "walk": {"fps": 6, "procedural": "hop_arc_lean_and_dust"},
            "working": {"fps": 5, "procedural": "typing_micro_bob_and_cyan_glow"},
            "thinking": {"fps": 1, "procedural": "contemplative_sway_and_dots"},
        },
        "characters": {
            "tarcisio": {
                "displayName": "Tarcísio",
                "states": {
                    "idle": ["tarcisio_parado.png"],
                    "walk": ["tarcisio_andando.png", "tarcisio_parado.png", "tarcisio_andando_2.png", "tarcisio_parado.png"],
                    "working": ["tarcisio_trabalhando.png", "tarcisio_trabalhando_2.png"],
                    "thinking": ["tarcisio_pensando.png"],
                },
            },
            "lucas": {
                "displayName": "Lucas",
                "states": {
                    "idle": ["lucas_parado.png"],
                    "walk": ["lucas_andando.png", "lucas_parado.png", "lucas_andando_2.png", "lucas_parado.png"],
                    "working": ["lucas_trabalhando.png", "lucas_trabalhando_2.png"],
                    "thinking": ["lucas_pensando.png"],
                },
            },
        },
    }
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print("DONE! Cut out 4 new animation frames & updated manifest.json")


if __name__ == "__main__":
    main()
