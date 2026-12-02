"""Write rig.json (torso rows, arm and leg columns) for every sprite PNG in a folder."""
import sys, os, json, glob
import numpy as np
from PIL import Image
d = sys.argv[1]
rig = {}
for f in sorted(glob.glob(os.path.join(d, "*.png"))):
    name = os.path.basename(f)[:-4]
    a = np.array(Image.open(f).convert("RGBA")).astype(int)
    al = a[..., 3] > 0
    h, w = al.shape
    widths = al.sum(1)
    full = np.where(widths >= w - 1)[0]                       # torso + arms rows are the widest
    t0, t1 = int(full.min()), int(full.max())
    row = a[t1 - 1, :, :3]
    skin = (row[:, 0] > row[:, 2] + 25) & (row[:, 0] > 90) & (row[:, 1] > 50) & (row[:, 0] - row[:, 1] < 90)
    aL = 0
    while aL + 1 < w and skin[aL + 1]: aL += 1
    aR = w - 1
    while aR - 1 > 0 and skin[aR - 1]: aR -= 1
    legs = np.where(al[min(h - 1, t1 + 2)])[0]
    aL = min(aL, int(legs.min())); aR = max(aR, int(legs.max()))   # arms end where the legs begin
    rig[name] = {"w": w, "h": h, "torso": [t0, t1], "armL": [0, int(aL)], "armR": [int(aR), w - 1],
                 "legs": [int(legs.min()), int(legs.max())]}
    print(name, rig[name])
json.dump(rig, open(os.path.join(d, "rig.json"), "w"), indent=1)
