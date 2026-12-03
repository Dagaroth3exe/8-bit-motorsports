"""Turn the raw logo images in LOGOS/ into clean transparent PNGs in webui/static/logos/.

For each logo:
  - optional crop (e.g. just the Ferrari shield out of the Ferrari/HP artwork)
  - background removal by flood fill from the image border (so white/red *inside*
    a logo survives), with soft alpha on the anti-aliased edge
  - trim to content and resize with antialiasing when needed
  - save as <team-slug>.png, preserving the original colours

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
                "crop": (0.20, 0.22, 0.42, 0.78), "remove_bg": True},   # shield only
    "mclaren": {"file": "McLaren_Racing_primary_logo_new.webp"},
    "mercedes": {"file": "Mercedes-AMG_Petronas_Formula_One_Team_Logo_(2026).webp"},
    "williams": {"file": "Williams_F1_logo_2026.png"},
    "alpine": {"file": "alpine-f1-team-logo-png_seeklogo-403886.png"},
    "audi": {"file": "audi-revolut-f1-team.png", "remove_bg": True},
    "aston-martin": {"file": "images (2).png", "remove_bg": True, "clear_bg_everywhere": True},
    "red-bull": {"file": "red-bull-oracle.png", "remove_bg": True, "clear_bg_everywhere": True},
    "haas": {"file": "images (4).png", "remove_bg": True},
    "racing-bulls": {"file": "f1_2026_rbu_logo.png"},
    "cadillac": {"file": "cadillac-black-on-white.png"},
    "motogp": {"file": "motogp-logo.png", "recolor": "#FFFFFF"},   # already transparent; black ink -> white for the dark UI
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


def recolor(im, hex_colour):
    """Repaint every (semi-)opaque pixel a single flat colour, keeping their alpha -
    for a single-colour logo that needs to switch, e.g. black ink for a dark background."""
    r, g, b = (int(hex_colour.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    a = np.array(im)
    a[..., 0] = r; a[..., 1] = g; a[..., 2] = b
    return Image.fromarray(a, "RGBA")


def trim(im, pad=4, max_side=512):
    bbox = im.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        im = im.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad)))
    im.thumbnail((max_side, max_side), Image.LANCZOS)
    return im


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
        if opt.get("recolor"):
            im = recolor(im, opt["recolor"])
        im = trim(im, pad=1, max_side=512)
        out = os.path.join(DST, f"{slug}.png")
        im.save(out, optimize=True)
        print(f"  {slug:13} <- {opt['file'][:50]:50} {im.size}")


if __name__ == "__main__":
    main()
