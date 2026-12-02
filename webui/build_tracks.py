"""Build webui/static/tracks/tracks.json: real circuit outlines for the 8-bit track maps.

Source: bacinger/f1-circuits (MIT licence), GeoJSON outlines of F1 circuits.
https://github.com/bacinger/f1-circuits

Each outline is matched to our circuit ids (f1_raw/extracted/circuits.csv),
simplified (Ramer-Douglas-Peucker, ~3 m tolerance, capped point count) and saved
as [lon, lat] points. Circuits without an outline are simply missing from the file;
the UI shows a placeholder for them.

Usage:
    .venv/bin/python webui/build_tracks.py            # uses the cached download if present
    .venv/bin/python webui/build_tracks.py --refresh  # re-download the outlines
"""
import argparse
import json
import math
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "webui", "static", "tracks")
SRC_URL = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson"
SRC_FILE = os.path.join(OUT_DIR, "f1-circuits.geojson")

# bacinger id -> our circuit id
MAP = {
    "au-1953": "melbourne", "bh-2002": "bahrain", "cn-2004": "shanghai", "es-1991": "catalunya",
    "mc-1929": "monaco", "ca-1978": "montreal", "fr-1969": "paul-ricard", "at-1969": "spielberg",
    "gb-1948": "silverstone", "de-1932": "hockenheimring", "hu-1986": "hungaroring", "be-1925": "spa-francorchamps",
    "it-1922": "monza", "sg-2008": "marina-bay", "ru-2014": "sirius", "jp-1962": "suzuka",
    "us-2012": "austin", "mx-1962": "mexico-city", "br-1940": "interlagos", "ae-2009": "yas-marina",
    "it-1953": "imola", "de-1927": "nurburgring", "pt-2008": "portimao", "it-1914": "mugello",
    "my-1999": "sepang", "tr-2005": "istanbul", "nl-1948": "zandvoort", "fr-1960": "magny-cours",
    "pt-1972": "estoril", "br-1977": "jacarepagua", "sa-2021": "jeddah", "us-2022": "miami",
    "qa-2004": "lusail", "es-2026": "madring", "az-2016": "baku", "us-2023": "las-vegas",
    "us-1909": "indianapolis", "ar-1952": "buenos-aires", "za-1961": "kyalami", "us-1956": "watkins-glen",
}


def to_xy(lon, lat, lat0):
    return lon * 111320 * math.cos(math.radians(lat0)), lat * 110540


def rdp(points, eps):
    """Ramer-Douglas-Peucker on metre coordinates; points = [(x, y, original)]"""
    if len(points) < 3:
        return points
    (x1, y1, _), (x2, y2, _) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-9
    dmax, idx = 0, 0
    for i in range(1, len(points) - 1):
        x, y, _ = points[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return rdp(points[:idx + 1], eps)[:-1] + rdp(points[idx:], eps)
    return [points[0], points[-1]]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--refresh", action="store_true")
    a = p.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    if a.refresh or not os.path.exists(SRC_FILE):
        req = urllib.request.Request(SRC_URL, headers={"User-Agent": "8bitF1World/1.0 (local fan project)"})
        with urllib.request.urlopen(req, timeout=60) as r, open(SRC_FILE, "wb") as f:
            f.write(r.read())
        print("downloaded", SRC_URL)

    data = json.load(open(SRC_FILE, encoding="utf-8"))
    out = {}
    for feat in data["features"]:
        props = feat["properties"]
        ours = MAP.get(props["id"])
        if not ours:
            print("  unmapped:", props["id"], props["Name"])
            continue
        geom = feat["geometry"]
        coords = geom["coordinates"] if geom["type"] == "LineString" else max(geom["coordinates"], key=len)
        lat0 = sum(c[1] for c in coords) / len(coords)
        pts = [(*to_xy(c[0], c[1], lat0), c) for c in coords]

        def simplify(eps):
            # a closed loop has start == end, so split it at the point farthest from the start
            k = max(range(len(pts)), key=lambda i: math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]))
            return rdp(pts[:k + 1], eps)[:-1] + rdp(pts[k:], eps)

        simp, eps = pts, 2.0
        while len(simp) > 320:                      # only shrink very detailed outlines
            simp = simplify(eps)
            eps *= 1.4
        out[ours] = {"name": props["Name"], "source_id": props["id"], "length_m": props.get("length"),
                     "coords": [[round(c[0], 6), round(c[1], 6)] for _, _, c in simp]}
        print(f"  {ours:18} <- {props['id']:8} {len(coords):5} -> {len(simp):4} pts")
    with open(os.path.join(OUT_DIR, "tracks.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    with open(os.path.join(OUT_DIR, "CREDITS.txt"), "w") as f:
        f.write("Circuit outlines: bacinger/f1-circuits (MIT licence)\n"
                "https://github.com/bacinger/f1-circuits\n"
                "Rebuild with: .venv/bin/python webui/build_tracks.py --refresh\n")
    print(f"wrote {len(out)} tracks to {OUT_DIR}/tracks.json")


if __name__ == "__main__":
    main()
