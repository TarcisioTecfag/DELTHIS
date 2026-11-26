import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

BRAIN_DIR = r"C:\Users\TEC FAG\.gemini\antigravity\brain\5801d953-42c2-4c95-a8af-2faf8008564f"
OUT_DIR = os.path.join(BRAIN_DIR, "sprites")
os.makedirs(OUT_DIR, exist_ok=True)

SPRITES = {
    "tarcisio_parado": "tarcisio_idle_v2_1795702917329.jpg",
    "tarcisio_andando": "tarcisio_escapists_preview_v2_1795702209764.jpg",
    "tarcisio_trabalhando": "tarcisio_working_1795702833140.jpg",
    "tarcisio_pensando": "tarcisio_thinking_v2_1795702879443.jpg",
    "lucas_parado": "lucas_idle_1795702836349.jpg",
    "lucas_andando": "lucas_escapists_preview_1795702502747.jpg",
    "lucas_trabalhando": "lucas_working_1795702838551.jpg",
    "lucas_pensando": "lucas_thinking_v2_1795702857466.jpg",
}


def flood_fill_exterior(dist: np.ndarray, threshold: float) -> np.ndarray:
    """Fast 4-connected exterior flood fill from all 4 image edges where dist <= threshold."""
    h, w = dist.shape
    passable = dist <= threshold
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
    # diagonals too for smoother 8-connected fringe handling
    out[1:, 1:] |= mask[:-1, :-1]
    out[1:, :-1] |= mask[:-1, 1:]
    out[:-1, 1:] |= mask[1:, :-1]
    out[:-1, :-1] |= mask[1:, 1:]
    return out


def remove_background_clean(img_path: str) -> tuple[Image.Image, tuple[int, int, int, int]]:
    im = Image.open(img_path).convert("RGB")
    rgb = np.array(im, dtype=np.float32)
    h, w, _ = rgb.shape

    # Median background color from the 4 corners
    corners = np.concatenate([
        rgb[:24, :24].reshape(-1, 3),
        rgb[:24, -24:].reshape(-1, 3),
        rgb[-24:, :24].reshape(-1, 3),
        rgb[-24:, -24:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(corners, axis=0)
    bg_luma = float(np.mean(bg))

    dist = np.linalg.norm(rgb - bg[None, None, :], axis=2)

    # Tight exterior flood-fill so we NEVER leak through bright glossy white bevel edges (luma ~245-255)
    bg_mask = flood_fill_exterior(dist, threshold=15.0)

    # Also detect enclosed interior background holes (e.g. armpit/waist gaps in tarcisio_parado)
    # that match the exact flat background color and are enclosed by dark outline pixels.
    luma = np.mean(rgb, axis=2)
    chroma = np.max(rgb, axis=2) - np.min(rgb, axis=2)
    interior_cand = (~bg_mask) & (dist <= 13.0) & (chroma <= 10.0)
    if np.any(interior_cand):
        seen = np.zeros((h, w), dtype=bool)
        ys, xs = np.where(interior_cand)
        for sy, sx in zip(ys.tolist(), xs.tolist()):
            if seen[sy, sx]:
                continue
            comp = []
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and interior_cand[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) >= 25:
                comp_mask = np.zeros((h, w), dtype=bool)
                cy_arr, cx_arr = zip(*comp)
                comp_mask[cy_arr, cx_arr] = True
                border = dilate_1px(comp_mask) & (~comp_mask)
                # Background holes between arms/legs are surrounded by dark black outline (not bright specular rim)
                dark_ratio = float(np.mean(luma[border] < 185.0))
                if dark_ratio >= 0.75:
                    bg_mask |= comp_mask
                    print(f"  -> removed enclosed bg hole ({len(comp)} px, dark_border={dark_ratio:.2f})")

    # Second pass: eat residual 1-2px JPEG halo strictly adjacent to bg_mask that is close to bg color
    # (low chroma/saturation and close to bg, without touching bright white highlights > bg_luma + 14)
    for thresh in (22.0, 28.0):
        ring = dilate_1px(bg_mask) & (~bg_mask)
        near_bg = ring & (dist <= thresh) & (chroma <= 18.0) & (luma <= bg_luma + 10.0) & (luma >= bg_luma - 28.0)
        bg_mask |= near_bg

    # Build smooth anti-aliased alpha channel + color de-fringing on the 2px border
    alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)

    ring1 = dilate_1px(bg_mask) & (~bg_mask)
    ring2 = dilate_1px(bg_mask | ring1) & (~bg_mask) & (~ring1)

    out_rgb = rgb.copy()

    # On ring1 (outermost foreground pixels directly touching transparency):
    # - If darker than bg (anti-aliased edge of black/dark 3D outline), compute analytical alpha and de-fringe!
    # - If brighter than bg (glossy white/silver specular bevel), keep crisp semi-smooth edge without darkening!
    dark_edge1 = ring1 & (luma < bg_luma - 8.0) & (chroma <= 24.0)
    # Estimate alpha from how far pixel moved from bg toward dark outline (luma ~25)
    a_est = np.clip((bg_luma - luma) / max(bg_luma - 35.0, 1.0), 0.0, 1.0)
    # Sharpen slightly so dark outline stays bold and crisp
    a_sharp = np.clip((a_est - 0.08) / 0.72, 0.0, 1.0)
    alpha[dark_edge1] = a_sharp[dark_edge1] * 255.0

    # De-fringe: un-premultiply bg color out of semi-transparent dark outline pixels
    semi = dark_edge1 & (a_sharp > 0.05) & (a_sharp < 0.99)
    for c in range(3):
        unmixed = (rgb[:, :, c] - (1.0 - a_sharp) * bg[c]) / np.maximum(a_sharp, 0.15)
        out_rgb[:, :, c] = np.where(semi, np.clip(unmixed, 0.0, 255.0), out_rgb[:, :, c])

    # Slight soft anti-aliasing on outermost bright specular rim pixels touching background
    bright_edge1 = ring1 & (luma >= bg_luma - 8.0) & (dist < 42.0)
    alpha[bright_edge1] = np.clip((dist[bright_edge1] - 10.0) / 28.0, 0.35, 1.0) * 255.0

    # Subtle de-fringe on ring2 where JPEG ringing lightened the black outline edge
    ring2_light_halo = ring2 & (luma > 130.0) & (luma < bg_luma - 10.0) & (chroma <= 18.0)
    a2 = np.clip((bg_luma - luma) / max(bg_luma - 45.0, 1.0), 0.55, 1.0)
    alpha[ring2_light_halo] = np.minimum(alpha[ring2_light_halo], a2[ring2_light_halo] * 255.0)
    for c in range(3):
        unmixed2 = (rgb[:, :, c] - (1.0 - a2) * bg[c]) / np.maximum(a2, 0.35)
        out_rgb[:, :, c] = np.where(ring2_light_halo, np.clip(unmixed2, 0.0, 255.0), out_rgb[:, :, c])

    rgba = np.dstack([
        np.clip(out_rgb, 0, 255).astype(np.uint8),
        np.clip(alpha, 0, 255).astype(np.uint8),
    ])

    # Tight bounding box where alpha > 20
    ys, xs = np.where(rgba[:, :, 3] > 20)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return Image.fromarray(rgba, mode="RGBA"), bbox


def build_contact_sheet(processed: dict[str, Image.Image], bg_mode: str, out_path: str):
    """Build 2 rows x 4 cols visual verification sheet on checkerboard / dark / light bg."""
    cell = 320
    pad = 20
    header = 34
    cols, rows = 4, 2
    W = cols * cell + (cols + 1) * pad
    H = rows * (cell + header) + (rows + 1) * pad

    if bg_mode == "dark":
        sheet = Image.new("RGBA", (W, H), (24, 27, 34, 255))
    elif bg_mode == "checker":
        sheet = Image.new("RGBA", (W, H), (220, 220, 220, 255))
        draw = ImageDraw.Draw(sheet)
        sq = 16
        for y in range(0, H, sq):
            for x in range(0, W, sq):
                if ((x // sq) + (y // sq)) % 2 == 0:
                    draw.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(185, 188, 194, 255))
    else:
        sheet = Image.new("RGBA", (W, H), (248, 250, 252, 255))

    order = [
        ("tarcisio_parado", "Tarcisio — Parado"),
        ("tarcisio_andando", "Tarcisio — Andando"),
        ("tarcisio_trabalhando", "Tarcisio — Trabalhando"),
        ("tarcisio_pensando", "Tarcisio — Pensando"),
        ("lucas_parado", "Lucas — Parado"),
        ("lucas_andando", "Lucas — Andando"),
        ("lucas_trabalhando", "Lucas — Trabalhando"),
        ("lucas_pensando", "Lucas — Pensando"),
    ]
    draw = ImageDraw.Draw(sheet)
    text_color = (235, 240, 248, 255) if bg_mode == "dark" else (30, 35, 45, 255)

    for idx, (key, label) in enumerate(order):
        r, c = divmod(idx, cols)
        x0 = pad + c * (cell + pad)
        y0 = pad + r * (cell + header + pad)
        spr = processed[key].resize((cell, cell), Image.Resampling.LANCZOS)
        sheet.alpha_composite(spr, (x0, y0))
        draw.text((x0 + 8, y0 + cell + 8), label, fill=text_color)

    sheet.convert("RGB").save(out_path, quality=94)


def main():
    raw_cutouts = {}
    bboxes = {}
    max_w = 0
    max_h = 0

    for name, filename in SPRITES.items():
        path = os.path.join(BRAIN_DIR, filename)
        rgba, bbox = remove_background_clean(path)
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        max_w = max(max_w, w)
        max_h = max(max_h, h)
        raw_cutouts[name] = rgba
        bboxes[name] = bbox
        print(f"{name:22s} bbox={bbox} size={w}x{h}")

    # Preserve exact original relative scale across all 8 sprites (so head sizes stay identical!),
    # horizontally centered, and feet-aligned to a shared bottom baseline on a uniform 512x512 canvas!
    target_size = 512
    margin = 24
    usable = target_size - 2 * margin
    scale = usable / float(max(max_w, max_h))
    baseline_y = target_size - margin

    final_sprites = {}
    for name, rgba in raw_cutouts.items():
        x0, y0, x1, y1 = bboxes[name]
        cropped = rgba.crop((x0, y0, x1, y1))
        nw = max(1, int(round(cropped.width * scale)))
        nh = max(1, int(round(cropped.height * scale)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

        canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
        px = (target_size - nw) // 2
        py = baseline_y - nh
        canvas.alpha_composite(resized, (px, py))

        out_file = os.path.join(OUT_DIR, f"{name}.png")
        canvas.save(out_file, optimize=True)
        final_sprites[name] = canvas

        # Also save full-resolution tight-cropped transparent PNG in sprites/hd/
        hd_dir = os.path.join(OUT_DIR, "hd")
        os.makedirs(hd_dir, exist_ok=True)
        cropped.save(os.path.join(hd_dir, f"{name}_hd.png"), optimize=True)

    # Generate verification contact sheets (dark mode + checkerboard)
    build_contact_sheet(final_sprites, "dark", os.path.join(BRAIN_DIR, "sprites_sheet_dark.png"))
    build_contact_sheet(final_sprites, "checker", os.path.join(BRAIN_DIR, "sprites_sheet_checker.png"))
    print(f"DONE! Saved 8 aligned 512x512 transparent PNGs to {OUT_DIR} (scale={scale:.4f})")


if __name__ == "__main__":
    main()
