"""Turn the raw logo images in LOGOS/ into clean transparent PNGs in webui/static/logos/.

For each logo:
  - optional crop (e.g. just the Ferrari shield out of the Ferrari/HP artwork)
  - background removal by flood fill from the image border (so white/red *inside*
    a logo survives), with soft alpha on the anti-aliased edge
  - optional recolour of white parts (white text would vanish on the light UI)
  - trim to content
  - 8-bit it: shrink onto a small pixel grid ("cells" = pixels on the long side),
    hard alpha, reduce to a few colours, scale back up with nearest neighbour
  - save as <team-slug>.png

Usage:
    .venv/bin/python webui/process_logos.py
"""
import os
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "LOGOS")
DST = os.path.join(ROOT, "webui", "static", "logos")

# output slug -> source file + processing options
LOGOS = {
    "ferrari": {"file": "67587a0c4e5f24001074a2ca-scuderia-ferrari-cadillac-2026-news.avif",
                "crop": (0.20, 0.22, 0.42, 0.78), "remove_bg": True, "cells": 30, "colors": 6},   # shield only
    # few orange pixels in the source, so give the brand colours explicitly
    "mclaren": {"file": "McLaren_Racing_primary_logo_new.webp", "cells": 84,
                "palette": [(17, 17, 17), (255, 128, 0)]},
    "mercedes": {"file": "Mercedes-AMG_Petronas_Formula_One_Team_Logo_(2026).webp", "cells": 48, "colors": 3},
    "williams": {"file": "Williams_F1_logo_2026.png", "cells": 64, "colors": 2},
    "alpine": {"file": "alpine-f1-team-logo-png_seeklogo-403886.png", "cells": 44, "colors": 2},
    "audi": {"file": "images (1).png", "remove_bg": True, "cells": 52, "colors": 2},
    "aston-martin": {"file": "images (2).png", "remove_bg": True, "clear_bg_everywhere": True, "white_to": (0, 111, 98), "cells": 60, "colors": 2},
    "red-bull": {"file": "red-bull-oracle.png", "remove_bg": True, "clear_bg_everywhere": True, "white_to": (30, 42, 90), "cells": 72,
                 "palette": [(30, 42, 90), (219, 10, 64), (255, 201, 6), (150, 154, 168)]},
    "haas": {"file": "images (4).png", "remove_bg": True, "cells": 32, "colors": 3},
    "racing-bulls": {"file": "f1_2026_rbu_logo.png", "cells": 76,
                     "palette": [(24, 52, 200), (245, 245, 250)]},
    "cadillac": {"file": "images.png", "remove_bg": True, "cells": 64, "colors": 2},
    "f1": {"file": "f1-logo-png-red-large-900x231.png", "cells": 56, "colors": 2},             # app brand mark
}


def load(path):
    try:
        import pillow_avif  # noqa: F401  (AVIF support on older Pillow)
    except ImportError:
        pass
    return Image.open(path).convert("RGBA")


def clear_colour(im, colour, tol=48, soft=40):
    """Make every pixel close to `colour` transparent, wherever it is: for backgrounds
    trapped inside letters (the counters of O, A, R, e...) that a flood fill from the
    edges can't reach. Only safe when that colour is never part of the logo itself."""
    a = np.array(im).astype(np.int32)
    dist = np.sqrt(((a[..., :3] - np.array(colour)) ** 2).sum(-1))
    alpha = np.clip((dist - tol) / soft * 255, 0, 255).astype(np.int32)
    a[..., 3] = np.minimum(a[..., 3], alpha)
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def border_colour(im):
    a = np.array(im.convert("RGB")).astype(np.int32)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    vals, counts = np.unique(border, axis=0, return_counts=True)
    return vals[counts.argmax()]


def remove_background(im, tol=48, soft=40):
    """Flood fill from every border pixel whose colour is close to the border's
    dominant colour; pixels just past the threshold get partial alpha."""
    a = np.array(im).astype(np.int32)
    h, w = a.shape[:2]
    rgb = a[..., :3]
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    vals, counts = np.unique(border, axis=0, return_counts=True)
    bg = vals[counts.argmax()]
    dist = np.sqrt(((rgb - bg) ** 2).sum(-1))
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if dist[y, x] < tol and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if dist[y, x] < tol and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and dist[ny, nx] < tol:
                seen[ny, nx] = True; q.append((ny, nx))
    alpha = a[..., 3].copy()
    alpha[seen] = 0
    # soften the edge: pixels next to removed area, still close-ish to bg
    edge = np.zeros_like(seen)
    edge[1:, :] |= seen[:-1, :]; edge[:-1, :] |= seen[1:, :]; edge[:, 1:] |= seen[:, :-1]; edge[:, :-1] |= seen[:, 1:]
    edge &= ~seen
    soft_mask = edge & (dist < tol + soft)
    alpha[soft_mask] = np.clip((dist[soft_mask] - tol) / soft * 255, 0, 255).astype(np.int32)
    a[..., 3] = np.minimum(a[..., 3], alpha)
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def recolor_white(im, color, thresh=200):
    a = np.array(im).astype(np.int32)
    rgb = a[..., :3]
    light = (rgb.min(-1) > thresh) & (a[..., 3] > 0)
    a[light, 0], a[light, 1], a[light, 2] = color
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def trim(im, pad=4, max_side=512):
    bbox = im.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        im = im.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad)))
    im.thumbnail((max_side, max_side), Image.LANCZOS)
    return im


def brand_palette(im, colors):
    """The logo's real colours: quantize only its fully opaque pixels."""
    a = np.array(im)
    solid = a[a[..., 3] > 230][:, :3]
    if len(solid) == 0:
        return np.array([[0, 0, 0]])
    if len(solid) > 200000:
        solid = solid[np.random.default_rng(0).choice(len(solid), 200000, replace=False)]
    strip = Image.fromarray(solid.reshape(1, -1, 3), "RGB")
    q = strip.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
    pal = np.array(q.getpalette()[:colors * 3]).reshape(-1, 3)
    used = np.unique(np.array(q))
    return pal[used]


def pixelate(im, cells=48, colors=4, alpha_cut=110, out_long=480, palette=None):
    """Redraw the logo on a coarse grid: box-average down (keeps shapes), hard
    alpha, snap every pixel to the logo's real colours, then nearest-neighbour back
    up so pixels stay square."""
    pal = np.array(palette) if palette else brand_palette(im, colors)
    w, h = im.size
    scale = cells / max(w, h)
    sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
    a = np.array(im).astype(np.float32)
    a[..., :3] *= a[..., 3:4] / 255.0            # premultiply: no fringe bleed
    sa = np.array(Image.fromarray(a.astype(np.uint8), "RGBA").resize((sw, sh), Image.BOX)).astype(np.float32)
    alpha = sa[..., 3]
    opaque = alpha >= alpha_cut
    rgb = np.zeros_like(sa[..., :3])
    rgb[opaque] = np.clip(sa[..., :3][opaque] * 255.0 / alpha[opaque][:, None], 0, 255)
    # colour distance + a penalty for saturation mismatch, so a grey anti-aliased
    # edge never snaps to a vivid brand colour (and vice versa)
    chroma = lambda c: c.max(-1) - c.min(-1)
    d = ((rgb[:, :, None, :] - pal[None, None, :, :]) ** 2).sum(-1)
    d += 2.0 * (chroma(rgb)[:, :, None] - chroma(pal.astype(np.float32))[None, None, :]) ** 2
    snapped = pal[d.argmin(-1)]
    out = np.zeros((sh, sw, 4), np.uint8)
    out[..., :3] = snapped
    out[..., 3] = np.where(opaque, 255, 0)
    k = max(1, out_long // max(sw, sh))
    return Image.fromarray(out, "RGBA").resize((sw * k, sh * k), Image.NEAREST)


def main():
    os.makedirs(DST, exist_ok=True)
    for slug, opt in LOGOS.items():
        path = os.path.join(SRC, opt["file"])
        if not os.path.exists(path):
            print(f"  skip {slug}: {opt['file']} not found")
            continue
        im = load(path)
        if "crop" in opt:
            l, t, r, b = opt["crop"]
            im = im.crop((int(l * im.width), int(t * im.height), int(r * im.width), int(b * im.height)))
        if opt.get("remove_bg"):
            bg = border_colour(im)
            im = remove_background(im)
            if opt.get("clear_bg_everywhere"):
                im = clear_colour(im, bg)
        if "white_to" in opt:
            im = recolor_white(im, opt["white_to"])
        im = trim(im, pad=0, max_side=1024)
        im = pixelate(im, opt.get("cells", 48), opt.get("colors", 4), palette=opt.get("palette"))
        out = os.path.join(DST, f"{slug}.png")
        im.save(out, optimize=True)
        print(f"  {slug:13} <- {opt['file'][:50]:50} {im.size}")


if __name__ == "__main__":
    main()
