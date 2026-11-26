import math
import os
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter

BRAIN = r"C:\Users\TEC FAG\.gemini\antigravity\brain\5801d953-42c2-4c95-a8af-2faf8008564f"
SPR_DIR = os.path.join(BRAIN, "sprites")
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_REG = r"C:\Windows\Fonts\segoeui.ttf"


def get_font(path: str, size: int):
    return ImageFont.truetype(path, size) if os.path.exists(path) else ImageFont.load_default()


def load_sprites(target_h: int) -> dict[str, Image.Image]:
    names = [
        "tarcisio_parado", "tarcisio_andando", "tarcisio_andando_2",
        "tarcisio_trabalhando", "tarcisio_trabalhando_2", "tarcisio_pensando",
        "lucas_parado", "lucas_andando", "lucas_andando_2",
        "lucas_trabalhando", "lucas_trabalhando_2", "lucas_pensando",
    ]
    out = {}
    for n in names:
        p = os.path.join(SPR_DIR, f"{n}.png")
        im = Image.open(p).convert("RGBA")
        if im.height != target_h:
            im = im.resize((target_h, target_h), Image.Resampling.LANCZOS)
        out[n] = im
    return out


def transform_anchored(spr: Image.Image, sx: float = 1.0, sy: float = 1.0, angle: float = 0.0, flip_x: bool = False) -> Image.Image:
    """Scale (squash & stretch) and rotate sprite cleanly anchored near bottom-center (feet)."""
    im = ImageOps.mirror(spr) if flip_x else spr
    w, h = im.size
    # Baseline is at 0.953 * h
    nw = max(4, int(round(w * sx)))
    nh = max(4, int(round(h * sy)))
    scaled = im.resize((nw, nh), Image.Resampling.BICUBIC)
    if abs(angle) > 0.05:
        scaled = scaled.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    return scaled


def paste_feet(canvas: Image.Image, spr: Image.Image, cx: float, foot_y: float, orig_h: int, sy: float = 1.0):
    """Paste transformed sprite so its feet land accurately at (cx, foot_y)."""
    # Original baseline padding from bottom is (1 - 0.953) * orig_h * sy
    pad_bottom = (1.0 - 0.953) * orig_h * sy
    px = int(round(cx - spr.width / 2.0))
    py = int(round(foot_y - spr.height + pad_bottom))
    canvas.alpha_composite(spr, (px, py))


def draw_shadow(draw: ImageDraw.ImageDraw, cx: float, foot_y: float, rx: float, ry: float, alpha: int = 110):
    draw.ellipse(
        [cx - rx, foot_y - ry, cx + rx, foot_y + ry],
        fill=(6, 9, 14, alpha),
    )


def draw_pill(draw: ImageDraw.ImageDraw, cx: float, y: float, text: str, dot_color: tuple, font, bg=(20, 26, 38, 232), border=(62, 74, 96, 255)):
    tb = draw.textbbox((0, 0), text, font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    pad_x, pad_y = 10, 5
    dot_r = 3.5
    total_w = pad_x * 2 + tw + (12 if dot_color else 0)
    total_h = th + pad_y * 2 + 2
    x0 = int(round(cx - total_w / 2))
    y0 = int(round(y - total_h))
    draw.rounded_rectangle([x0, y0, x0 + total_w, y0 + total_h], radius=10, fill=bg, outline=border, width=1)
    tx = x0 + pad_x
    if dot_color:
        dy = y0 + total_h / 2
        draw.ellipse([tx, dy - dot_r, tx + dot_r * 2, dy + dot_r], fill=dot_color)
        tx += 12
    draw.text((tx, y0 + pad_y - 1), text, fill=(236, 242, 252, 255), font=font)


def draw_cyan_glow(canvas: Image.Image, cx: float, cy: float, radius: int, intensity: float):
    """Soft additive-style cyan laptop glow."""
    glow = Image.new("RGBA", (radius * 2, radius * 2), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r in range(radius, 4, -6):
        t = 1.0 - (r / radius)
        a = int(round(intensity * (t ** 1.8) * 58))
        gd.ellipse([radius - r, radius - r, radius + r, radius + r], fill=(56, 210, 255, a))
    canvas.alpha_composite(glow, (int(cx - radius), int(cy - radius)))


def draw_thinking_dots(draw: ImageDraw.ImageDraw, cx: float, top_y: float, phase: float):
    """Clean animated bouncing thought dots above character head."""
    # Mini pill bubble
    w, h = 44, 22
    x0, y0 = int(cx - w / 2), int(top_y - h)
    draw.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=11, fill=(26, 33, 48, 240), outline=(88, 108, 145, 255), width=1)
    for i in range(3):
        bounce = max(0.0, math.sin(phase * 2 * math.pi - i * 0.9))
        dx = x0 + 12 + i * 10
        dy = y0 + 11 - bounce * 4.5
        r = 2.6 + bounce * 0.8
        col = (140 + int(90 * bounce), 185 + int(60 * bounce), 255, 255)
        draw.ellipse([dx - r, dy - r, dx + r, dy + r], fill=col)


def draw_code_particles(draw: ImageDraw.ImageDraw, cx: float, base_y: float, phase: float, font):
    glyphs = [">_", "{}", "()", "OK"]
    for i, g in enumerate(glyphs):
        p = (phase + i * 0.25) % 1.0
        px = cx + 22 + math.sin(p * 4.0 + i * 2.1) * 14 + (i - 1.5) * 9
        py = base_y - p * 44
        alpha = int(255 * math.sin(p * math.pi))
        if alpha > 20:
            col = (90, 228, 255, alpha) if i % 2 == 0 else (120, 255, 190, alpha)
            draw.text((px, py), g, fill=col, font=font)


def save_crisp_gif(frames: list[Image.Image], out_path: str, fps: int = 20):
    """Save clean, low-artifact palette GIF (global palette built from sampled frames)."""
    # Build shared global palette from composite sample of frames to prevent flicker!
    sample_indices = np.linspace(0, len(frames) - 1, min(12, len(frames)), dtype=int)
    w, h = frames[0].size
    strip = Image.new("RGB", (w, h * len(sample_indices)))
    for idx, fi in enumerate(sample_indices):
        strip.paste(frames[fi].convert("RGB"), (0, idx * h))
    palette_img = strip.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)

    pal_frames = []
    for f in frames:
        q = f.convert("RGB").quantize(palette=palette_img, dither=Image.Dither.NONE)
        pal_frames.append(q)

    duration_ms = int(round(1000 / fps))
    pal_frames[0].save(
        out_path,
        save_all=True,
        append_images=pal_frames[1:],
        duration=duration_ms,
        loop=0,
        optimize=True,
    )
    print(f"Saved {out_path} ({len(frames)} frames @ {fps}fps, {os.path.getsize(out_path)/1024:.1f} KB)")


def render_states_showcase(sprites: dict[str, Image.Image]):
    """4 states x 2 characters animated side-by-side showcase."""
    W, H = 920, 500
    fps = 20
    n_frames = 40  # 2.0s crisp seamless loop

    f_title = get_font(FONT_BOLD, 17)
    f_label = get_font(FONT_BOLD, 13)
    f_sub = get_font(FONT_REG, 11)
    f_glyph = get_font(FONT_BOLD, 11)

    cell_w, cell_h = 206, 198
    pad_x, pad_y = 18, 16
    top_y = 48

    states = [
        ("parado", "Parado (Idle)", (52, 211, 153, 255)),
        ("andando", "Andando (Walk Cycle)", (96, 165, 250, 255)),
        ("trabalhando", "Trabalhando (Typing)", (34, 211, 238, 255)),
        ("pensando", "Pensando (Thinking)", (192, 132, 252, 255)),
    ]
    chars = [("tarcisio", "Tarcísio"), ("lucas", "Lucas")]

    frames = []
    spr_h = 152

    for fi in range(n_frames):
        t = fi / n_frames  # 0..1 seamless loop
        canvas = Image.new("RGBA", (W, H), (16, 20, 28, 255))
        draw = ImageDraw.Draw(canvas, "RGBA")

        # Header
        draw.text((pad_x, 14), "Preview Animada — Estados dos Agentes (Tarcísio & Lucas)", fill=(235, 241, 252, 255), font=f_title)
        draw.text((W - 235, 18), "Sprites RGBA + Animação Híbrida", fill=(138, 152, 178, 255), font=f_sub)

        for r, (ckey, cname) in enumerate(chars):
            for c, (skey, slabel, scol) in enumerate(states):
                x0 = pad_x + c * (cell_w + pad_x)
                y0 = top_y + r * (cell_h + pad_y)
                cx = x0 + cell_w / 2
                foot_y = y0 + cell_h - 36

                # Card bg
                draw.rounded_rectangle([x0, y0, x0 + cell_w, y0 + cell_h], radius=14, fill=(24, 30, 42, 255), outline=(48, 58, 78, 255), width=1)

                # Subtle floor line
                draw.line([x0 + 18, foot_y + 2, x0 + cell_w - 18, foot_y + 2], fill=(44, 54, 72, 255), width=1)

                # Slight character phase offset so Tarcísio & Lucas don't move robotically in sync
                tp = (t + (0.0 if r == 0 else 0.18)) % 1.0

                if skey == "parado":
                    breath = math.sin(tp * 2 * math.pi)
                    sx = 1.0 - 0.014 * breath
                    sy = 1.0 + 0.026 * breath
                    draw_shadow(draw, cx, foot_y + 1, 36 - 2 * breath, 7, 120)
                    im = transform_anchored(sprites[f"{ckey}_parado"], sx=sx, sy=sy)
                    paste_feet(canvas, im, cx, foot_y, spr_h, sy=sy)

                elif skey == "andando":
                    # 4-beat walk cycle (2 complete steps per 2s loop)
                    cycle = (tp * 2.0) % 1.0
                    beat = int(cycle * 4) % 4
                    frame_map = [f"{ckey}_andando", f"{ckey}_parado", f"{ckey}_andando_2", f"{ckey}_parado"]
                    hop = abs(math.sin(cycle * 2 * math.pi)) * 10.0
                    lean = math.sin(cycle * 2 * math.pi) * 2.8
                    # Scrolling floor dashes to sell forward motion
                    for d in range(5):
                        dx = x0 + 22 + ((d * 38 - int(tp * 190)) % (cell_w - 44))
                        draw.line([dx, foot_y + 6, dx + 12, foot_y + 6], fill=(64, 78, 102, 180), width=2)
                    # Cute dust puff on stride peaks
                    if hop > 5.0:
                        dust_a = int(120 * (1.0 - (hop - 5.0) / 6.0))
                        draw.ellipse([cx - 34, foot_y - 6, cx - 22, foot_y + 4], fill=(160, 174, 198, max(20, dust_a)))
                    draw_shadow(draw, cx, foot_y + 1, 36 - hop * 0.7, 7 - hop * 0.15, 115)
                    im = transform_anchored(sprites[frame_map[beat]], sx=1.0, sy=1.0, angle=lean)
                    paste_feet(canvas, im, cx, foot_y - hop, spr_h)

                elif skey == "trabalhando":
                    # Rapid alternating typing keystroke (4Hz)
                    step = int(tp * 8) % 2
                    key_im = sprites[f"{ckey}_trabalhando" if step == 0 else f"{ckey}_trabalhando_2"]
                    bob = 1.5 if step == 1 else 0.0
                    glow_i = 1.0 if step == 1 else 0.55
                    draw_cyan_glow(canvas, cx + 18, foot_y - 54, 52, glow_i)
                    draw_shadow(draw, cx + 4, foot_y + 1, 44, 8, 125)
                    im = transform_anchored(key_im, sx=1.0 + 0.008 * step, sy=1.0 - 0.012 * step)
                    paste_feet(canvas, im, cx + 4, foot_y + bob, spr_h, sy=1.0 - 0.012 * step)
                    draw_code_particles(draw, cx + 8, foot_y - 76, tp * 2.0, f_glyph)

                elif skey == "pensando":
                    sway = math.sin(tp * 2 * math.pi)
                    angle = sway * 2.2
                    dy = math.sin(tp * 4 * math.pi) * 1.5
                    draw_shadow(draw, cx, foot_y + 1, 35, 7, 115)
                    im = transform_anchored(sprites[f"{ckey}_pensando"], angle=angle)
                    paste_feet(canvas, im, cx, foot_y - dy, spr_h)
                    draw_thinking_dots(draw, cx + 52, y0 + 34, tp * 2.0)

                # Bottom label + colored dot
                dot_x = x0 + 14
                dot_y = y0 + cell_h - 17
                draw.ellipse([dot_x, dot_y - 4, dot_x + 8, dot_y + 4], fill=scol)
                draw.text((dot_x + 14, dot_y - 8), f"{cname} · {slabel.split(' ')[0]}", fill=(224, 232, 246, 255), font=f_label)

        frames.append(canvas)

    save_crisp_gif(frames, os.path.join(BRAIN, "preview_estados_animados.gif"), fps=fps)


def render_office_demo(sprites_lg: dict[str, Image.Image]):
    """Mini animated Antigravity Virtual Office scene showing Tarcísio & Lucas moving, working, thinking."""
    W, H = 900, 440
    fps = 20
    n_frames = 120  # 6.0s rich seamless loop!

    f_title = get_font(FONT_BOLD, 16)
    f_sub = get_font(FONT_REG, 11)
    f_pill = get_font(FONT_BOLD, 11)
    f_glyph = get_font(FONT_BOLD, 12)
    f_desk = get_font(FONT_BOLD, 10)

    spr_h = 152

    # Pre-render static stylized dark-mode office room background
    bg = Image.new("RGBA", (W, H), (14, 18, 26, 255))
    bd = ImageDraw.Draw(bg, "RGBA")

    # Top bar
    bd.rectangle([0, 0, W, 44], fill=(20, 25, 36, 255))
    bd.line([0, 44, W, 44], fill=(42, 52, 72, 255), width=1)
    bd.ellipse([18, 16, 28, 26], fill=(52, 211, 153, 255))
    bd.text((36, 12), "ANTIGRAVITY OFFICE HARNESS — LIVE PREVIEW", fill=(236, 242, 252, 255), font=f_title)
    bd.rounded_rectangle([W - 190, 10, W - 16, 34], radius=10, fill=(28, 38, 56, 255), outline=(58, 80, 118, 255), width=1)
    bd.text((W - 176, 15), "2 agentes ativos · 60 FPS", fill=(148, 198, 255, 255), font=f_sub)

    # Office back wall
    wall_y = 148
    bd.rectangle([0, 45, W, wall_y], fill=(21, 27, 39, 255))
    bd.line([0, wall_y, W, wall_y], fill=(54, 66, 90, 255), width=2)

    # Back wall architectural glass window + Kanban whiteboard decor
    bd.rounded_rectangle([320, 62, 580, 134], radius=8, fill=(28, 36, 52, 255), outline=(66, 82, 112, 255), width=2)
    bd.text((334, 70), "KANBAN · AGENTS", fill=(148, 168, 204, 255), font=f_desk)
    # Mini sticky notes on wall board
    for i, col in enumerate([(52, 211, 153, 220), (56, 189, 248, 220), (192, 132, 252, 220), (251, 191, 36, 220)]):
        nx = 336 + i * 58
        bd.rounded_rectangle([nx, 90, nx + 46, 122], radius=4, fill=col)

    # Wall windows left/right
    for wx in (44, 656):
        bd.rounded_rectangle([wx, 62, wx + 200, 134], radius=8, fill=(18, 26, 42, 255), outline=(52, 68, 98, 255), width=2)
        bd.line([wx + 100, 62, wx + 100, 134], fill=(52, 68, 98, 255), width=2)
        # Subtle window light diagonal
        bd.polygon([(wx + 16, 132), (wx + 54, 64), (wx + 80, 64), (wx + 42, 132)], fill=(38, 56, 86, 80))

    # Floor tiles grid
    for gx in range(0, W, 45):
        bd.line([gx, wall_y + 1, gx, H], fill=(22, 28, 40, 255), width=1)
    for gy in range(wall_y + 36, H, 45):
        bd.line([0, gy, W, gy], fill=(22, 28, 40, 255), width=1)

    # Center Lounge Rug
    bd.rounded_rectangle([310, 242, 590, 392], radius=22, fill=(24, 32, 48, 255), outline=(56, 72, 104, 255), width=2)
    bd.rounded_rectangle([320, 252, 580, 382], radius=16, fill=(28, 37, 54, 255), outline=(44, 58, 84, 255), width=1)
    bd.text((394, 362), "LOUNGE · SYNC ZONE", fill=(102, 122, 158, 255), font=f_desk)

    # Desk 1 (Left — Tarcísio Station) & Desk 2 (Right — Lucas Station)
    def draw_station(x, y, label, accent):
        # Floor zone mat
        bd.rounded_rectangle([x - 24, y + 62, x + 196, y + 234], radius=16, fill=(22, 28, 40, 255), outline=(44, 54, 74, 255), width=1)
        # Desk surface
        bd.rounded_rectangle([x, y, x + 172, y + 44], radius=10, fill=(34, 42, 58, 255), outline=(68, 82, 110, 255), width=2)
        # Desk LED accent bar
        bd.rounded_rectangle([x + 14, y + 8, x + 158, y + 13], radius=3, fill=accent)
        # Station tag cleanly placed along bottom edge of floor mat (never occluded by characters!)
        tb = bd.textbbox((0, 0), label, font=f_desk)
        tw = tb[2] - tb[0]
        bd.text((x + 86 - tw // 2, y + 214), label, fill=(116, 134, 168, 255), font=f_desk)

    draw_station(62, 164, "STATION 01 · TARCÍSIO", (56, 189, 248, 220))
    draw_station(666, 164, "STATION 02 · LUCAS", (168, 85, 247, 220))

    # Helper to compute smooth ease in-out
    def ease(u: float) -> float:
        u = max(0.0, min(1.0, u))
        return u * u * (3 - 2 * u)

    def eval_tarcisio(t: float):
        if t < 0.18:
            u = ease(t / 0.18)
            return (400 + (150 - 400) * u, 362 + (366 - 362) * u, "andando", True, "Indo pra estação...", (96, 165, 250, 255))
        elif t < 0.52:
            return (150, 366, "trabalhando", False, "Codando agente...", (34, 211, 238, 255))
        elif t < 0.70:
            return (150, 366, "pensando", False, "Analisando logs...", (192, 132, 252, 255))
        elif t < 0.88:
            u = ease((t - 0.70) / 0.18)
            return (150 + (400 - 150) * u, 366 + (362 - 366) * u, "andando", False, "Alinhando com Lucas", (96, 165, 250, 255))
        else:
            return (400, 362, "parado", False, "Pronto · Online", (52, 211, 153, 255))

    def eval_lucas(t: float):
        if t < 0.34 or t >= 0.96:
            return (752, 366, "trabalhando", False, "Rodando testes...", (34, 211, 238, 255))
        elif t < 0.50:
            u = ease((t - 0.34) / 0.16)
            return (752 + (505 - 752) * u, 366 + (362 - 366) * u, "andando", True, "Indo pro lounge...", (96, 165, 250, 255))
        elif t < 0.66:
            return (505, 362, "pensando", False, "Revisando deploy...", (192, 132, 252, 255))
        elif t < 0.80:
            return (505, 362, "parado", False, "Aprovado!", (52, 211, 153, 255))
        else:
            u = ease((t - 0.80) / 0.16)
            return (505 + (752 - 505) * u, 362 + (366 - 362) * u, "andando", False, "Voltando ao PC...", (96, 165, 250, 255))

    frames = []
    for fi in range(n_frames):
        t = fi / n_frames
        canvas = bg.copy()
        draw = ImageDraw.Draw(canvas, "RGBA")

        agents = [
            ("tarcisio", "Tarcísio", *eval_tarcisio(t)),
            ("lucas", "Lucas", *eval_lucas(t)),
        ]
        # Depth sort by foot Y
        agents.sort(key=lambda a: a[3])

        for ckey, cname, x, foot_y, state, flip_x, status_txt, scol in agents:
            if state == "parado":
                breath = math.sin(t * 12 * math.pi)
                sx, sy = 1.0 - 0.013 * breath, 1.0 + 0.025 * breath
                draw_shadow(draw, x, foot_y + 2, 36, 8, 130)
                im = transform_anchored(sprites_lg[f"{ckey}_parado"], sx=sx, sy=sy, flip_x=flip_x)
                paste_feet(canvas, im, x, foot_y, spr_h, sy=sy)
                pill_y = foot_y - 144

            elif state == "andando":
                cycle = (t * 10.0) % 1.0
                beat = int(cycle * 4) % 4
                fmap = [f"{ckey}_andando", f"{ckey}_parado", f"{ckey}_andando_2", f"{ckey}_parado"]
                hop = abs(math.sin(cycle * 2 * math.pi)) * 11.0
                lean = (-2.6 if flip_x else 2.6) * math.sin(cycle * 2 * math.pi)
                # Dust puff behind heels
                if hop > 5.0:
                    dx = x + (34 if flip_x else -34)
                    draw.ellipse([dx - 6, foot_y - 5, dx + 6, foot_y + 5], fill=(155, 172, 198, 95))
                draw_shadow(draw, x, foot_y + 2, 36 - hop * 0.7, 8 - hop * 0.15, 125)
                im = transform_anchored(sprites_lg[fmap[beat]], angle=lean, flip_x=flip_x)
                paste_feet(canvas, im, x, foot_y - hop, spr_h)
                pill_y = foot_y - 148 - hop * 0.5

            elif state == "trabalhando":
                step = (fi // 4) % 2
                key_im = sprites_lg[f"{ckey}_trabalhando" if step == 0 else f"{ckey}_trabalhando_2"]
                glow_i = 1.0 if step == 1 else 0.55
                draw_cyan_glow(canvas, x + 18, foot_y - 54, 56, glow_i)
                draw_shadow(draw, x + 4, foot_y + 2, 44, 9, 135)
                im = transform_anchored(key_im, sx=1.0 + 0.008 * step, sy=1.0 - 0.012 * step)
                paste_feet(canvas, im, x + 4, foot_y + (1.5 if step else 0.0), spr_h, sy=1.0 - 0.012 * step)
                draw_code_particles(draw, x + 10, foot_y - 78, (t * 6.0) % 1.0, f_glyph)
                pill_y = foot_y - 144

            else:  # pensando
                sway = math.sin(t * 8 * math.pi)
                draw_shadow(draw, x, foot_y + 2, 36, 8, 125)
                im = transform_anchored(sprites_lg[f"{ckey}_pensando"], angle=sway * 2.2)
                paste_feet(canvas, im, x, foot_y - math.sin(t * 16 * math.pi) * 1.5, spr_h)
                draw_thinking_dots(draw, x + 54, foot_y - 114, (t * 6.0) % 1.0)
                pill_y = foot_y - 148

            # Live Antigravity Agent Status Badge
            draw_pill(draw, x, pill_y, f"{cname}: {status_txt}", scol, f_pill)

        # Progress footer hint
        bd_bar_w = int((W - 36) * t)
        draw.rounded_rectangle([18, H - 14, W - 18, H - 9], radius=3, fill=(28, 35, 50, 255))
        draw.rounded_rectangle([18, H - 14, 18 + max(6, bd_bar_w), H - 9], radius=3, fill=(56, 189, 248, 220))

        frames.append(canvas)

    save_crisp_gif(frames, os.path.join(BRAIN, "preview_escritorio_demo.gif"), fps=fps)


def main():
    sprites = load_sprites(152)
    render_states_showcase(sprites)
    render_office_demo(sprites)


if __name__ == "__main__":
    main()
