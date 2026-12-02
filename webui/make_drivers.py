"""Build sprites for drivers without card art, in the same style as the card sprites.

Each new driver = a head from one card sprite (picked for a similar haircut) recoloured
to the driver's real hair / skin / eye colours (read off photos), on a body from another
card sprite recoloured to the team's kit. Writes PNGs into webui/static/sprites/drivers/;
run make_rig.py afterwards.

    .venv/bin/python webui/make_drivers.py
"""
import colorsys
import json
import os

import numpy as np
from PIL import Image

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "sprites", "drivers")
RIG = json.load(open(os.path.join(D, "rig.json")))

SKIN = {"fair": (240, 176, 146), "light": (234, 170, 136), "olive": (208, 148, 110), "tan": (188, 130, 94)}   # matched to the card art
HAIR = {"black": (30, 26, 26), "darkbrown": (66, 44, 32), "brown": (96, 64, 42), "lightbrown": (132, 94, 60),
        "darkblond": (158, 122, 78), "blond": (206, 172, 112)}
EYES = {"brown": (86, 54, 34), "dark": (42, 30, 26), "blue": (78, 124, 176), "grey": (104, 116, 120)}


# ---------------------------------------------------------------- kits: pixel -> new colour (or None = keep)

def hsv(c):
    return colorsys.rgb_to_hsv(*(np.array(c[:3]) / 255.0))


def lum(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def scale(target, l, ref):
    return tuple(int(v) for v in np.clip(np.array(target) * (l / ref), 0, 255))


def kit_alpine(c):          # from Williams white: white -> Alpine blue, blue -> pink
    h, s, v = hsv(c); l = lum(c)
    if s < 0.18 and l > 120: return scale((20, 104, 222), l, 225)
    if s > 0.35 and 0.5 < h < 0.7: return scale((255, 128, 186), l, 120)
    return None


def kit_racing_bulls(c):    # from Williams: keep white, blues -> RB blue, light blue -> red accent
    h, s, v = hsv(c)
    if s > 0.35 and 0.5 < h < 0.7: return scale((26, 52, 176), lum(c), 110)
    return None


def kit_haas(c):            # from Mercedes black: teal/blue -> red, keep black and white
    h, s, v = hsv(c)
    if s > 0.3 and 0.4 < h < 0.7: return scale((222, 24, 36), lum(c), 120)
    return None


def kit_audi(c):            # from Mercedes: black -> titanium grey, teal -> Audi red
    h, s, v = hsv(c); l = lum(c)
    if s > 0.3 and 0.4 < h < 0.7: return scale((206, 14, 46), l, 120)
    if s < 0.25 and l < 110: return tuple(int(x) for x in np.clip(np.array((92, 96, 104)) * (0.55 + l / 110), 0, 255))
    return None


def kit_cadillac(c):        # from Red Bull: navy -> black, red -> white, yellow -> gold
    h, s, v = hsv(c); l = lum(c)
    if s > 0.45 and (h < 0.05 or h > 0.92): return scale((64, 64, 68), l, 60)   # the bull -> dark grey
    if s > 0.45 and 0.08 < h < 0.18: return (204, 166, 76)                      # yellow -> gold
    if l < 110: return tuple(int(x) for x in np.clip(np.array((30, 30, 32)) * (0.5 + l / 60), 0, 255))
    return None


KITS = {"Alpine": ("alexander-albon", kit_alpine), "Racing Bulls": ("carlos-sainz-jr", kit_racing_bulls),
        "Haas": ("george-russell", kit_haas), "Audi": ("kimi-antonelli", kit_audi),
        "Cadillac": ("max-verstappen", kit_cadillac)}

# id: team, head donor, hair, skin, eyes, extras
DRIVERS = {
    "pierre-gasly":      ("Alpine", "carlos-sainz-jr", "darkbrown", "fair", "brown", {}),
    "franco-colapinto":  ("Alpine", "lando-norris", "lightbrown", "fair", "brown", {}),
    "liam-lawson":       ("Racing Bulls", "charles-leclerc", "darkblond", "fair", "grey", {}),
    "arvid-lindblad":    ("Racing Bulls", "kimi-antonelli", "black", "olive", "dark", {}),
    "yuki-tsunoda":      ("Racing Bulls", "isack-hadjar", "black", "light", "dark", {}),
    "esteban-ocon":      ("Haas", "george-russell", "darkbrown", "fair", "brown", {}),
    "oliver-bearman":    ("Haas", "alexander-albon", "darkbrown", "fair", "brown", {}),
    "rafael-camara":     ("Haas", "isack-hadjar", "black", "olive", "brown", {}),
    "nico-hulkenberg":   ("Audi", "oscar-piastri", "darkblond", "fair", "blue", {}),
    "gabriel-bortoleto": ("Audi", "max-verstappen", "darkbrown", "fair", "brown", {}),
    "sergio-perez":      ("Cadillac", "fernando-alonso", "black", "tan", "dark", {}),
    "valtteri-bottas":   ("Cadillac", "max-verstappen", "blond", "fair", "blue", {"moustache": True}),
}


def load(name):
    return np.array(Image.open(os.path.join(D, name + ".png")).convert("RGBA")).astype(int)


def facing_left(name):      # wide (3/4-view) arm on the viewer's left
    R = RIG[name]
    return (R["armL"][1] - R["armL"][0]) >= (R["armR"][1] - R["armR"][0])


def orient(a, name, want_left):
    return a if facing_left(name) == want_left else a[:, ::-1]


def is_skin(c):
    r, g, b = c[:3]
    return r > 120 and r - b > 30 and g > b - 5 and r > g


def recolor_head(a, top_rows, hair, skin, eyes):
    """a: donor sprite (RGBA ints). Head = rows < top_rows."""
    head = a[:top_rows]
    px = [(y, x) for y in range(head.shape[0]) for x in range(head.shape[1]) if head[y, x, 3]]
    cols = {p: tuple(head[p][:3]) for p in px}
    white = {p for p, c in cols.items() if min(c) > 185 and max(c) - min(c) < 45}
    rest = [p for p in px if p not in white]
    L = np.array([lum(cols[p]) for p in rest])
    # Otsu split: bright = skin, dark = hair / brows / beard
    best, thr = -1, 120
    for t in range(60, 200, 2):
        lo, hi = L[L < t], L[L >= t]
        if len(lo) < 5 or len(hi) < 5: continue
        var = len(lo) * len(hi) * (lo.mean() - hi.mean()) ** 2
        if var > best: best, thr = var, t
    skin_px = {p for p in rest if lum(cols[p]) >= thr and is_skin(cols[p])}
    iris = set()
    for (y, x) in white:
        for dx in (-1, 1, -2, 2):
            q = (y, x + dx)
            if q in cols and q not in white and q not in skin_px: iris.add(q)
    hair_px = [p for p in rest if p not in skin_px and p not in iris]
    sref = np.median([lum(cols[p]) for p in skin_px])
    href = max(20, np.median([lum(cols[p]) for p in hair_px]))
    out = a.copy()
    for p in skin_px: out[p][:3] = scale(SKIN[skin], lum(cols[p]), sref)
    for p in hair_px: out[p][:3] = scale(HAIR[hair], lum(cols[p]), href)
    for p in iris: out[p][:3] = scale(EYES[eyes], lum(cols[p]), max(30, lum(cols[p])))
    return out, white


def add_moustache(a, white, hair):
    ys = [y for y, _ in white]; xs = [x for _, x in white]
    y = max(ys) + 4
    cx = (min(xs) + max(xs)) / 2
    col = scale(HAIR[hair], 1, 1.15)
    for x in range(int(cx - 4), int(cx + 5)):
        if a[y, x, 3]: a[y, x, :3] = col
    for x in (int(cx - 4), int(cx + 4)):
        if a[y + 1, x, 3]: a[y + 1, x, :3] = col
    return a


def build(id_, spec, want_left):
    team, head_donor, hair, skin, eyes, extra = spec
    body_donor, kit = KITS[team]
    H = orient(load(head_donor), head_donor, want_left)
    B = orient(load(body_donor), body_donor, want_left)
    th, tb = RIG[head_donor]["torso"][0], RIG[body_donor]["torso"][0]
    H, white = recolor_head(H, th, hair, skin, eyes)
    if extra.get("moustache"): H = add_moustache(H, white, hair)
    # body: recolour the kit, hands get the driver's skin
    body = B[tb:].copy()
    hands = [(y, x) for y in range(body.shape[0]) for x in range(body.shape[1])
             if body[y, x, 3] and is_skin(body[y, x]) and lum(body[y, x]) > 110]
    # hands: same mapping as the face (reference = the body donor's face skin)
    bd = B[:tb]
    face = [lum(bd[y, x]) for y in range(bd.shape[0]) for x in range(bd.shape[1])
            if bd[y, x, 3] and is_skin(bd[y, x]) and lum(bd[y, x]) > 120]
    href = np.median(face) if face else 180
    for y in range(body.shape[0]):
        for x in range(body.shape[1]):
            if not body[y, x, 3] or (y, x) in hands: continue
            c = kit(tuple(body[y, x, :3]))
            if c: body[y, x, :3] = c
    for p in hands: body[p][:3] = scale(SKIN[skin], lum(body[p]), href)
    w = max(H.shape[1], body.shape[1])
    out = np.zeros((th + body.shape[0], w, 4), int)
    hx = (w - H.shape[1]) // 2; bx = (w - body.shape[1]) // 2
    out[:th, hx:hx + H.shape[1]] = H[:th]
    out[th:, bx:bx + body.shape[1]] = body
    Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(D, id_ + ".png"))
    print("wrote", id_, out.shape[1], "x", out.shape[0])


if __name__ == "__main__":
    by_team = {}
    for id_, spec in DRIVERS.items():
        n = by_team.setdefault(spec[0], 0); by_team[spec[0]] += 1
        build(id_, spec, want_left=(n % 2 == 0))        # teammates face each other, like the cards
