"""F1 news headlines for the home carousel.

Sources: Autosport and RaceFans RSS feeds (independent motorsport press, public
feeds, no key). We only show headline + excerpt + the publisher's own thumbnail
(from their RSS <enclosure>, meant for downstream display like this) and link
out to the article -- no article text is copied or hosted here.
"""
import html
import json
import os
import re
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUNDLED_CACHE = os.path.join(ROOT, "webui", "cache")
CACHE_DIR = os.environ.get("F1W_CACHE_DIR") or ("/tmp/f1w-cache" if os.environ.get("VERCEL") else BUNDLED_CACHE)
CACHE_FILE = os.path.join(CACHE_DIR, "news.json")
UA = {"User-Agent": "8bitF1World/1.0 (local fan project)"}
TTL = 1800
FEEDS = [
    ("Autosport", "https://www.autosport.com/rss/f1/news/"),
    ("RaceFans", "https://www.racefans.net/feed/"),
]
MAX_ITEMS = 12

_lock = threading.Lock()
_mem = None


def _strip_html(text):
    text = re.sub(r"<a class=.more.[^>]*>.*?</a>", "", text or "", flags=re.S)
    text = re.sub(r"<[^>]+>", " ", text)
    return html.unescape(re.sub(r"\s+", " ", text)).strip()


def _parse_feed(source, url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=15) as r:
        root = ET.fromstring(r.read())
    items = []
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        if not title or not link:
            continue
        pub = item.findtext("pubDate")
        try:
            ts = parsedate_to_datetime(pub).timestamp() if pub else 0
        except (TypeError, ValueError):
            ts = 0
        enclosure = item.find("enclosure")
        image = enclosure.get("url") if enclosure is not None and (enclosure.get("type") or "").startswith("image/") else None
        items.append({"title": html.unescape(title), "link": link, "source": source,
                      "summary": _strip_html(item.findtext("description"))[:180], "image": image, "ts": ts})
    return items


def _fetch():
    items = []
    errors = []
    for source, url in FEEDS:
        try:
            items.extend(_parse_feed(source, url))
        except Exception as e:
            errors.append(f"{source}: {type(e).__name__}")
    items.sort(key=lambda x: x["ts"], reverse=True)
    return items[:MAX_ITEMS], errors


def get_news(force=False):
    """{items, fetched_at, source}. Never raises."""
    global _mem
    with _lock:
        now = time.time()
        if _mem and not force and now - _mem["_t"] < TTL:
            return _finish(_mem)
        items, errors = _fetch()
        if items:
            os.makedirs(CACHE_DIR, exist_ok=True)
            with open(CACHE_FILE, "w") as f:
                json.dump({"fetched_at": now, "items": items}, f)
            source = "live" if not errors else f"live (partial: {', '.join(errors)})"
            fetched = now
        else:
            cache_file = CACHE_FILE if os.path.exists(CACHE_FILE) else os.path.join(BUNDLED_CACHE, "news.json")
            if os.path.exists(cache_file):
                c = json.load(open(cache_file))
                items, fetched, source = c["items"], c["fetched_at"], f"cached copy (feeds unavailable: {', '.join(errors)})"
            else:
                items, fetched, source = [], now, f"unavailable: {', '.join(errors)}"
        result = {"items": items, "fetched_at": fetched, "source": source, "_t": now}
        _mem = result
        return _finish(result)


def _finish(result):
    return {k: v for k, v in result.items() if k != "_t"}
