"""Cut driver sprites out of DDS-style trading cards (sharp, ~8.34 px per sprite pixel).
usage: cut_cards.py OUT_DIR image:driver-id ..."""
import sys, json, os
import numpy as np
from PIL import Image
from scipy import ndimage

P = 8.34
out = sys.argv[1]
def phase(g, p):
    g = g - g.mean()
    return (-np.angle((g * np.exp(-2j*np.pi*np.arange(len(g))/p)).sum())/(2*np.pi)*p) % p

for spec in sys.argv[2:]:
    path, name = spec.rsplit(":", 1)
    a = np.array(Image.open(path).convert("RGB")).astype(float)
    X0, X1, Y0, Y1 = 190, 570, 110, 620                         # inside the card frame
    reg = a[Y0:Y1, X0:X1]; L = reg.mean(-1)
    bg = np.median(reg[:20, :20].reshape(-1, 3), 0)
    ox = phase(np.abs(np.diff(L, axis=1)).sum(0), P) + 0.5
    oy = phase(np.abs(np.diff(L, axis=0)).sum(1), P) + 0.5
    xs = np.arange(ox + P/2, reg.shape[1] - 2, P); ys = np.arange(oy + P/2, reg.shape[0] - 2, P)
    g = np.array([[reg[int(y)-1:int(y)+2, int(x)-1:int(x)+2].reshape(-1, 3).mean(0) for x in xs] for y in ys])
    d = np.abs(g - bg).sum(-1)
    solid = d > 25                                              # anything that isn't flat background
    # halo + shadow: the outermost rings of non-background cells that are tinted versions of the bg.
    # A cell is "tint" if its hue is close to the bg's (difference roughly along the bg->white or bg->black line).
    def tint(c):
        for t in np.linspace(0, 1, 21):
            if np.abs(c - (bg + (255 - bg) * t)).sum() < 34 or np.abs(c - bg * (1 - t)).sum() < 34:
                return True
        for k in np.linspace(0.5, 1.5, 41):                     # brighter / darker shades of the bg
            if np.abs(c - np.clip(bg * k, 0, 255)).sum() < 30:
                return True
        return False
    m = solid.copy()
    # the halo: the outermost ring of the figure is a single colour; learn it from this card
    ring = ndimage.binary_dilation(~m) & m
    halo = np.median(g[ring], 0)
    near_halo = np.abs(g - halo).sum(-1) < 40
    for _ in range(2):
        ring = ndimage.binary_dilation(~m) & m
        m &= ~(ring & near_halo)
    # the drop shadow under the feet: darker shades of the bg, only in the figure's bottom rows
    def shadowish(c):
        return any(np.abs(c - bg * k).sum() < 32 for k in np.linspace(0.45, 0.95, 26)) or np.abs(c - halo).sum() < 40
    for _ in range(4):
        rows = np.where(m.any(1))[0]
        bottom = rows.max()
        ring = ndimage.binary_dilation(~m) & m
        peel = np.zeros_like(m)
        for j in range(max(0, bottom - 3), bottom + 1):
            for i in np.where(ring[j])[0]:
                if shadowish(g[j, i]): peel[j, i] = True
        if not peel.any(): break
        m &= ~peel
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = lab == (1 + int(np.argmax(sizes)))
    m = ndimage.binary_fill_holes(m)
    yy, xx = np.where(m)
    y0, y1, x0, x1 = yy.min(), yy.max(), xx.min(), xx.max()
    rgba = np.zeros((y1 - y0 + 1, x1 - x0 + 1, 4), np.uint8)
    rgba[..., :3] = g[y0:y1+1, x0:x1+1].clip(0, 255).astype(np.uint8)
    rgba[..., 3] = m[y0:y1+1, x0:x1+1] * 255
    Image.fromarray(rgba, "RGBA").save(os.path.join(out, name + ".png"))
    print(name, rgba.shape[1], "x", rgba.shape[0])
