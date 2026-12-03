"""Live race feed (and replays) from OpenF1 (https://openf1.org), for the Live page.

OpenF1's data for finished sessions (2023 on) is free and needs no key; real-time data during a
session needs a paid account. Set OPENF1_API_KEY (e.g. in the Vercel project's environment) to use
it; without a key a session in progress is shown as soon as OpenF1 publishes it, and finished
sessions can always be replayed.

    session_info(session_key=None)   the session to show (live now, else the latest race) + drivers
    snapshot(session_key, t=None)    the race at time t: order, gaps, laps, tyres, pits, flags, car x/y

Never raises on network trouble: callers get {"error": ...} instead.
"""
import json
import os
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://api.openf1.org/v1/"
UA = {"User-Agent": "8bitF1World/1.0 (fan project)"}
KEY = os.environ.get("OPENF1_API_KEY", "").strip()

_lock = threading.Lock()
_cache = {}          # key -> (expires_at, value)


def _get(path, params, ttl):
    """GET an OpenF1 endpoint with a small in-memory cache (ttl seconds; None = forever)."""
    qs = "&".join(f"{k}={urllib.parse.quote(str(v), safe=':.+-')}" for k, v in params.items())
    url = f"{API}{path}?{qs}"
    now = time.time()
    with _lock:
        hit = _cache.get(url)
        if hit and (hit[0] is None or hit[0] > now):
            return hit[1]
    headers = dict(UA)
    if KEY:
        headers["Authorization"] = f"Bearer {KEY}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code != 404:                                         # OpenF1 answers "no rows" with a 404
            raise
        data = []
    with _lock:
        if len(_cache) > 400:
            _cache.clear()
        _cache[url] = (None if ttl is None else now + ttl, data)
    return data


def _ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def _iso(d):
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]


def _slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return "-".join("".join(ch if ch.isalnum() else " " for ch in s).split())


# ---------------------------------------------------------------- which session

def _sessions(year):
    return _get("sessions", {"year": year}, 600)


def pick_session(session_key=None, now=None):
    now = now or datetime.now(timezone.utc)
    sessions = [s for s in _sessions(now.year) if not s.get("is_cancelled")]
    if now.month < 3:                                             # off-season: last year's races too
        sessions = [s for s in _sessions(now.year - 1) if not s.get("is_cancelled")] + sessions
    if session_key:
        return next((s for s in sessions if s["session_key"] == int(session_key)), None) or \
            (lambda r: r[0] if r else None)(_get("sessions", {"session_key": int(session_key)}, None))
    for s in sessions:                                            # a session on track right now
        if _ts(s["date_start"]) - timedelta(minutes=10) <= now <= _ts(s["date_end"]) + timedelta(minutes=30):
            return s
    done = [s for s in sessions if _ts(s["date_end"]) < now and s["session_type"] == "Race"]
    return done[-1] if done else None


def recent_races(now=None, n=6):
    now = now or datetime.now(timezone.utc)
    rs = [s for s in _sessions(now.year) if s["session_type"] == "Race" and not s.get("is_cancelled") and _ts(s["date_end"]) < now]
    return [{"session_key": s["session_key"], "session_name": s["session_name"], "location": s["location"],
             "country": s["country_name"], "date": s["date_start"][:10]} for s in rs[-n:][::-1]]


# ---------------------------------------------------------------- per-session data

def _static(k, live):
    """Data loaded once per session (re-read every few seconds while it's live)."""
    ttl = 8 if live else None
    return {
        "drivers": _get("drivers", {"session_key": k}, 3600 if live else None),
        "position": _get("position", {"session_key": k}, ttl),
        "laps": _get("laps", {"session_key": k}, ttl),
        "stints": _get("stints", {"session_key": k}, ttl),
        "pit": _get("pit", {"session_key": k}, ttl),
        "race_control": _get("race_control", {"session_key": k}, ttl),
    }


def driver_matcher(our_drivers):
    """function(full name, last name) -> our driver id, for names like "Andrea Kimi ANTONELLI"."""
    by_slug, by_last = {}, {}
    for i, n in our_drivers:
        sl = _slug(n)
        for suffix in ("-jr", "-sr", "-ii", "-iii"):              # "Carlos Sainz Jr." -> carlos-sainz
            sl = sl[:-len(suffix)] if sl.endswith(suffix) else sl
        by_slug[sl] = i
        by_last.setdefault(sl.split("-")[-1], []).append(i)

    def match(full, last=""):
        slug = _slug(full)
        last = _slug(last) or (slug.split("-")[-1] if slug else "")
        if slug in by_slug:
            return by_slug[slug]
        return by_last[last][0] if len(by_last.get(last, [])) == 1 else None
    return match


# ---------------------------------------------------------------- F1's own live timing (relay)
RELAY_KEY = "f1w:live"
RELAY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "live.json")


def relay_snapshot(max_age=None):
    """The latest snapshot written by f1relay.mjs (Upstash Redis on Vercel, else a local file),
    or None when there is none newer than max_age seconds (i.e. no session on)."""
    max_age = max_age if max_age is not None else int(os.environ.get("F1W_RELAY_MAX_AGE", "45"))
    url = os.environ.get("UPSTASH_REDIS_REST_URL", "").rstrip("/")
    tok = os.environ.get("UPSTASH_REDIS_REST_READONLY_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN")
    try:
        if url and tok:
            req = urllib.request.Request(f"{url}/get/{RELAY_KEY}", headers={"Authorization": f"Bearer {tok}"})
            with urllib.request.urlopen(req, timeout=5) as r:
                raw = json.load(r).get("result")
            snap = json.loads(raw) if raw else None
        elif os.path.exists(RELAY_FILE):
            snap = json.load(open(RELAY_FILE, encoding="utf-8"))
        else:
            return None
    except Exception:
        return None
    if not snap or time.time() * 1000 - snap.get("updated", 0) > max_age * 1000:
        return None
    return snap


def relay_info(snap, our_drivers=(), circuit_for=None):
    """session_info()-style description of the relay's live session."""
    s = snap.get("session", {})
    start = s.get("start") or ""
    try:                                                          # local start time + GMT offset -> UTC
        h, m, *_ = (s.get("gmt") or "00:00:00").lstrip("-").split(":")
        sign = -1 if (s.get("gmt") or "").startswith("-") else 1
        start_utc = _iso(datetime.fromisoformat(start).replace(tzinfo=timezone.utc) - sign * timedelta(hours=int(h), minutes=int(m)))
    except Exception:
        start_utc = start
    match = driver_matcher(our_drivers)
    drivers = {n: {**d, "id": match(d.get("name", ""))} for n, d in snap.get("drivers", {}).items()}
    try:
        recent = recent_races()
    except Exception:
        recent = []
    return {"session_key": "f1", "source": "f1", "name": s.get("name", ""), "type": s.get("type", ""),
            "location": s.get("location", ""), "circuit": s.get("circuit", ""), "year": s.get("year", ""),
            "date_start": start_utc, "live": True, "realtime": True, "laps": snap.get("laps", 0),
            "circuit_id": circuit_for(start_utc) if circuit_for and start_utc else None,
            "start": None, "finish": None, "lap_starts": [], "drivers": drivers, "recent": recent}


def session_info(session_key=None, our_drivers=(), circuit_for=None):
    """our_drivers: [(id, name)] of current drivers, to link OpenF1 numbers to our driver cards.
    circuit_for: function(date) -> our circuit id for the race weekend around that date."""
    try:
        s = pick_session(session_key)
        if not s:
            return {"error": "no session found"}
        now = datetime.now(timezone.utc)
        live = _ts(s["date_start"]) - timedelta(minutes=10) <= now <= _ts(s["date_end"]) + timedelta(minutes=30)
        k = s["session_key"]
        st = _static(k, live)
        match = driver_matcher(our_drivers)
        drivers = {}
        for d in st["drivers"]:
            our = match(d.get("full_name") or "", d.get("last_name") or "")
            drivers[str(d["driver_number"])] = {
                "code": d.get("name_acronym") or "", "name": (d.get("full_name") or "").title(),
                "team": d.get("team_name") or "", "colour": "#" + (d.get("team_colour") or "888888"), "id": our}
        laps = st["laps"]
        lap_starts = {}
        for L in laps:                                            # first car to start each lap = leader
            if L.get("date_start"):
                n = L["lap_number"]
                if n not in lap_starts or L["date_start"] < lap_starts[n]:
                    lap_starts[n] = L["date_start"]
        first = lap_starts.get(1) or s["date_start"]
        last_lap = max(lap_starts) if lap_starts else 0
        end = max((L["date_start"] for L in laps if L.get("date_start")), default=s["date_end"])
        return {
            "session_key": k, "name": s["session_name"], "type": s["session_type"], "location": s["location"],
            "country": s["country_name"], "circuit": s["circuit_short_name"], "date_start": s["date_start"],
            "date_end": s["date_end"], "live": live, "realtime": bool(KEY), "year": s["year"],
            "circuit_id": circuit_for(s["date_start"]) if circuit_for else None,
            "start": _iso(_ts(first) - timedelta(seconds=40)), "finish": _iso(_ts(end) + timedelta(minutes=3)),
            "laps": last_lap, "lap_starts": [[n, lap_starts[n]] for n in sorted(lap_starts)],
            "drivers": drivers, "recent": recent_races(),
        }
    except Exception as e:                                        # offline, rate limited, API down...
        return {"error": f"OpenF1 unavailable ({type(e).__name__})"}


def _latest(rows, t, key="driver_number"):
    out = {}
    for r in rows:
        if r.get("date") and r["date"] <= t:
            k = r.get(key)
            if k not in out or r["date"] >= out[k]["date"]:
                out[k] = r
    return out


def _track_status(rc, t):
    status = "GREEN"
    for m in rc:
        if not m.get("date") or m["date"] > t:
            continue
        msg = (m.get("message") or "").upper()
        if m.get("category") == "SafetyCar":
            if "DEPLOYED" in msg:
                status = "VSC" if "VIRTUAL" in msg else "SC"
            elif "ENDING" in msg or "IN THIS LAP" in msg:
                status = "GREEN"
        elif m.get("flag") == "RED" and m.get("scope") == "Track":
            status = "RED"
        elif m.get("flag") == "CHEQUERED":
            status = "CHEQUERED"
        elif m.get("flag") in ("GREEN", "CLEAR") and m.get("scope") == "Track" and status == "RED":
            status = "GREEN"
    return status


def snapshot(session_key, t=None, window=6):
    """The race at time t (ISO string, UTC); None = now. Car x/y cover the `window` seconds up to t."""
    window = max(3, min(int(window or 6), 15))
    try:
        s = pick_session(session_key)
        if not s:
            return {"error": "no session found"}
        now = datetime.now(timezone.utc)
        live = t is None
        tt = now if t is None else _ts(t if "+" in t or t.endswith("Z") else t + "+00:00")
        T = _iso(tt)
        k = s["session_key"]
        st = _static(k, live or tt > now - timedelta(hours=3))
        win = lambda sec: {"session_key": k, "date>": _iso(tt - timedelta(seconds=sec)), "date<": T}
        ttl = 4 if live else None
        with ThreadPoolExecutor(2) as ex:                         # the two moment-specific calls, in parallel
            fi, fl = ex.submit(_get, "intervals", win(15), ttl), ex.submit(_get, "location", win(window), ttl)
            intervals, locations = fi.result(), fl.result()

        pos = _latest(st["position"], T)
        gaps = _latest(intervals, T)
        lap_now = {}
        for L in st["laps"]:
            if L.get("date_start") and L["date_start"] <= T:
                lap_now[L["driver_number"]] = max(lap_now.get(L["driver_number"], 0), L["lap_number"])
        pits = {}
        for p in st["pit"]:
            if p.get("date") and p["date"] <= T:
                pits[p["driver_number"]] = pits.get(p["driver_number"], 0) + 1
        cars = []
        for num, p in pos.items():
            lap = lap_now.get(num, 0)
            stint = None
            for x in st["stints"]:
                if x["driver_number"] == num and (x.get("lap_start") or 1) <= max(lap, 1):
                    stint = x
            g = gaps.get(num, {})
            cars.append({"n": num, "pos": p["position"], "lap": lap,
                         "gap": g.get("gap_to_leader"), "int": g.get("interval"),
                         "tyre": (stint or {}).get("compound"),
                         "age": ((stint or {}).get("tyre_age_at_start") or 0) + max(0, lap - ((stint or {}).get("lap_start") or 1)) if stint else None,
                         "pits": pits.get(num, 0)})
        cars.sort(key=lambda c: c["pos"])
        loc = {}
        t0 = tt - timedelta(seconds=window)
        for r in locations:
            if r.get("x") is None or (r["x"] == 0 and r["y"] == 0):
                continue
            loc.setdefault(str(r["driver_number"]), []).append(
                [int((_ts(r["date"]) - t0).total_seconds() * 1000), r["x"], r["y"]])
        rc = [m for m in st["race_control"] if m.get("date") and m["date"] <= T]
        msgs = [{"t": m["date"], "lap": m.get("lap_number"), "msg": m.get("message"), "flag": m.get("flag"),
                 "cat": m.get("category")} for m in rc[-8:][::-1]]
        return {"session_key": k, "t": T, "live": live, "lap": max(lap_now.values(), default=0),
                "window": window, "status": _track_status(st["race_control"], T), "cars": cars, "loc": loc, "messages": msgs}
    except Exception as e:
        return {"error": f"OpenF1 unavailable ({type(e).__name__})"}


def trace(session_key):
    """One clean lap of one car's x/y (about 300 points), to fit OpenF1's frame onto our map."""
    try:
        s = pick_session(session_key)
        if not s:
            return {"error": "no session found"}
        k = s["session_key"]
        laps = _get("laps", {"session_key": k}, None)
        # a mid-race lap without a pit stop: lap 5 of the winner-ish (first car to start lap 5)
        cands = sorted((L for L in laps if L.get("lap_number") in (5, 6) and L.get("date_start") and L.get("lap_duration")),
                       key=lambda L: (L["lap_number"], L["date_start"]))
        if not cands:
            return {"error": "no laps yet"}
        L = cands[0]
        a = _ts(L["date_start"])
        rows = _get("location", {"session_key": k, "driver_number": L["driver_number"],
                                 "date>": _iso(a), "date<": _iso(a + timedelta(seconds=L["lap_duration"]))}, None)
        pts = [[r["x"], r["y"]] for r in rows if r.get("x") is not None and (r["x"], r["y"]) != (0, 0)]
        return {"session_key": k, "points": pts[::max(1, len(pts) // 320)]}
    except Exception as e:
        return {"error": f"OpenF1 unavailable ({type(e).__name__})"}

