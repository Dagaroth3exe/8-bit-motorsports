"""Official F1 race-highlight videos for the Highlights tab.

Videos come only from the official FORMULA 1 YouTube channel and every id is
verified with YouTube's oEmbed endpoint (title must be "Race Highlights | <year>
<Grand Prix>", channel must be FORMULA 1) before it is used.

  - refresh(): reads the channel's public RSS feed (latest 15 uploads). Run
    regularly (the server does it hourly; update_data.py does it too), so each
    new race's highlights are picked up within hours of upload.
  - backfill(season): searches the channel for a season's highlights (best effort,
    YouTube's page format can change) and verifies each hit.

Everything found is kept in webui/cache/highlights.json, so it survives restarts.
"""
import json
import os
import re
import threading
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUNDLED = os.path.join(ROOT, "webui", "cache", "highlights.json")
# Vercel's disk is read-only except /tmp: new finds go there, on top of the bundled list.
_DIR = os.environ.get("F1W_CACHE_DIR") or ("/tmp/f1w-cache" if os.environ.get("VERCEL") else None)
CACHE = os.path.join(_DIR, "highlights.json") if _DIR else BUNDLED
CHANNEL_ID = "UCB_qr75-ydFVKSF9Dmo6izg"          # FORMULA 1
RSS = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
SEARCH = "https://www.youtube.com/@Formula1/search?query={q}"
TITLE_RE = re.compile(r"Race Highlights \| (\d{4}) (.+?Grand Prix(?: in [A-Za-z ]+)?)$")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) 8bitF1World/1.0", "Accept-Language": "en-US,en;q=0.9"}
TTL = 3600

_lock = threading.Lock()
_last_refresh = 0.0


def _get(url, timeout=20):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def load():
    for path in (CACHE, BUNDLED):
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            continue
    return {}


def save(videos):
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    tmp = CACHE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(videos, f, indent=1, ensure_ascii=False)
    os.replace(tmp, CACHE)


def verify(video_id):
    """(year, gp, title) if the id is an official race-highlights video, else None."""
    url = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(f"https://www.youtube.com/watch?v={video_id}")
    try:
        d = json.loads(_get(url, 15))
    except Exception:
        return None                                   # missing, private, or embedding disabled
    m = TITLE_RE.fullmatch(d.get("title", ""))
    if d.get("author_name") != "FORMULA 1" or not m:
        return None
    return int(m.group(1)), m.group(2), d["title"]


def _add(videos, vid, year, gp, title, published=None):
    videos[vid] = {"id": vid, "year": year, "gp": gp, "title": title, "published": published,
                   "thumb": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"}


def refresh(force=False):
    """Pick up new highlights from the channel's RSS feed (at most hourly). Never raises."""
    global _last_refresh
    with _lock:
        if not force and time.time() - _last_refresh < TTL:
            return 0
        _last_refresh = time.time()
        videos, added = load(), 0
        try:
            xml = _get(RSS)
        except Exception:
            return 0
        for vid, title, pub in re.findall(r"<yt:videoId>(.*?)</yt:videoId>.*?<title>(.*?)</title>.*?<published>(.*?)</published>", xml, re.S):
            title = title.replace("&amp;", "&")
            m = TITLE_RE.fullmatch(title)
            if m and vid not in videos:               # the feed is the channel's own, so the id is genuine
                _add(videos, vid, int(m.group(1)), m.group(2), title, pub[:10])
                added += 1
        if added:
            try:
                save(videos)
            except OSError:
                pass
        return added


def backfill(season, races=None):
    """Search the channel for a season's highlights and keep the verified ones.
    races: Grand Prix names still missing, searched one by one (the broad search
    only returns the first page of results)."""
    videos = load()
    queries = [f"Race Highlights {season} Grand Prix"] + [f"Race Highlights {season} {name}" for name in (races or [])]
    cands = set()
    for q in queries:
        try:
            cands |= set(re.findall(r'"videoId":"([\w-]{11})"', _get(SEARCH.format(q=urllib.parse.quote(q)), 30)))
        except Exception:
            pass
        time.sleep(0.5)
    added = 0
    for vid in sorted(cands - set(videos)):
        v = verify(vid)
        if v and v[0] == season:
            _add(videos, vid, *v)
            added += 1
        time.sleep(0.25)
    save(videos)
    return added


# ---------------------------------------------------------------- matching videos to races

def _tokens(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = s.replace("sao paulo", "brazilian").replace("são paulo", "brazilian")
    return {t for t in re.findall(r"[a-z]+", s) if t not in {"grand", "prix", "gp", "the", "of", "in", "de"}}


def for_season(races, season):
    """Attach the best-matching highlight video to each race of the season."""
    vids = [v for v in load().values() if v["year"] == season]
    used = set()
    out = []
    for r in races:
        want = _tokens(r["name"])
        best, score = None, 0
        for v in vids:
            if v["id"] in used:
                continue
            have = _tokens(v["gp"])
            s = len(want & have) / max(1, len(have))
            if want == have:
                s = 2
            if s > score:
                best, score = v, s
        if best and score >= 0.5:
            used.add(best["id"])
        else:
            best = None
        out.append({**r, "video": best})
    return out
