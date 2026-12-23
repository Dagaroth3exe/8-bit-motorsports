"""Live F1 calendar for the UI and the chatbot.

Source: the Jolpica F1 API (https://api.jolpi.ca), the open successor to Ergast.
No scraping, no key. The season is cached on disk and refreshed at most once an
hour; if the API is unreachable the cache is used, and if there is no cache the
local data (f1_raw/extracted/races.csv: dates only) is used.
"""
import csv
import json
import os
import re
import threading
import time
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUNDLED_CACHE = os.path.join(ROOT, "webui", "cache")
# Vercel's disk is read-only except /tmp: write fresh copies there, fall back to the bundled ones.
CACHE_DIR = os.environ.get("F1W_CACHE_DIR") or ("/tmp/f1w-cache" if os.environ.get("VERCEL") else BUNDLED_CACHE)
RACES_CSV = os.path.join(ROOT, "f1_raw", "extracted", "races.csv")
CIRCUITS_CSV = os.path.join(ROOT, "f1_raw", "extracted", "circuits.csv")
GPS_CSV = os.path.join(ROOT, "f1_raw", "extracted", "grands-prix.csv")
DRIVERS_CSV = os.path.join(ROOT, "f1_raw", "extracted", "drivers.csv")
API = "https://api.jolpi.ca/ergast/f1/{season}.json"
TTL = 3600

# Jolpica circuitId -> our circuit id (where they differ)
JOLPICA_CIRCUITS = {
    "albert_park": "melbourne", "villeneuve": "montreal", "red_bull_ring": "spielberg", "spa": "spa-francorchamps",
    "americas": "austin", "rodriguez": "mexico-city", "vegas": "las-vegas", "marina_bay": "marina-bay",
    "yas_marina": "yas-marina", "losail": "lusail", "jeddah": "jeddah", "bahrain": "bahrain", "imola": "imola",
    "ricard": "paul-ricard", "istanbul": "istanbul", "sochi": "sirius", "portimao": "portimao", "mugello": "mugello",
    "nurburgring": "nurburgring", "hockenheimring": "hockenheimring", "sepang": "sepang", "baku": "baku",
}
SESSIONS = [("FirstPractice", "Practice 1"), ("SecondPractice", "Practice 2"), ("ThirdPractice", "Practice 3"),
            ("SprintQualifying", "Sprint Qualifying"), ("SprintShootout", "Sprint Shootout"), ("Sprint", "Sprint"),
            ("Qualifying", "Qualifying")]

_lock = threading.Lock()
_mem = {}


def _read(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _iso(d, t):
    if not d:
        return None
    return f"{d}T{t or '00:00:00Z'}".replace("ZZ", "Z") if t else f"{d}T12:00:00Z"


def _local_names():
    drivers = {r["id"]: r["name"] for r in _read(DRIVERS_CSV)}
    gps = {r["id"]: r["full_name"] for r in _read(GPS_CSV)}
    circuits = {r["id"]: r for r in _read(CIRCUITS_CSV)}
    return drivers, gps, circuits


def _from_local(season):
    """Fallback: dates (no session times) from the local race list."""
    drivers, gps, circuits = _local_names()
    races = []
    for r in _read(RACES_CSV):
        if int(r["year"]) != season:
            continue
        c = circuits.get(r["circuit"], {})
        races.append({"round": int(r["round"]), "name": gps.get(r["grand_prix"], r["official_name"]),
                      "circuit_id": r["circuit"], "circuit_name": c.get("full_name", r["circuit"]),
                      "locality": c.get("place", ""), "country": c.get("country", "").replace("-", " ").title(),
                      "start": _iso(r["date"], None), "sessions": [], "time_known": False})
    return races


def _fetch(season):
    req = urllib.request.Request(API.format(season=season), headers={"User-Agent": "8bitF1World/1.0 (local fan project)"})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.load(r)
    out = []
    for x in data["MRData"]["RaceTable"]["Races"]:
        cid = x["Circuit"]["circuitId"]
        loc = x["Circuit"]["Location"]
        sessions = [{"name": label, "start": _iso(x[k]["date"], x[k].get("time"))}
                    for k, label in SESSIONS if k in x]
        sessions.sort(key=lambda s: s["start"] or "")
        out.append({"round": int(x["round"]), "name": x["raceName"], "circuit_id": JOLPICA_CIRCUITS.get(cid, cid.replace("_", "-")),
                    "circuit_name": x["Circuit"]["circuitName"], "locality": loc.get("locality", ""), "country": loc.get("country", ""),
                    "lat": float(loc["lat"]), "lon": float(loc["long"]),
                    "start": _iso(x["date"], x.get("time")), "sessions": sessions, "time_known": bool(x.get("time"))})
    return out


def get_season(season=None, force=False):
    """{season, source, fetched_at, races, next_round}. Never raises.

    When season isn't given, once the auto-detected (current calendar year) season has
    run its last race, this rolls forward to next year's calendar instead of showing a
    finished season indefinitely until next January.
    """
    auto = season is None
    season = season or datetime.now(timezone.utc).year
    cache_file = os.path.join(CACHE_DIR, f"schedule_{season}.json")
    with _lock:
        now = time.time()
        hit = _mem.get(season)
        if hit and not force and now - hit["_t"] < TTL:
            result = hit
        else:
            source, races = None, None
            try:
                fetched_races = _fetch(season)
                if not fetched_races:
                    raise LookupError(f"Jolpica has no {season} schedule yet")
                races, source = fetched_races, "Jolpica F1 API (live)"
                os.makedirs(CACHE_DIR, exist_ok=True)
                with open(cache_file, "w") as f:
                    json.dump({"fetched_at": now, "races": races}, f)
                fetched = now
            except Exception as e:  # offline, rate limited, API down, no data yet...
                if not os.path.exists(cache_file):
                    cache_file = os.path.join(BUNDLED_CACHE, os.path.basename(cache_file))
                if os.path.exists(cache_file):
                    c = json.load(open(cache_file))
                    label = str(e) if isinstance(e, LookupError) else f"API unavailable: {type(e).__name__}"
                    races, fetched, source = c["races"], c["fetched_at"], f"cached copy ({label})"
                else:
                    races, fetched, source = _from_local(season), now, "local data (dates only, API unavailable)"
            result = {"season": season, "source": source, "fetched_at": fetched, "races": races, "_t": now}
            _attach_results(result)
            _mem[season] = result
    finished = _finish(result)
    if auto and finished["races"] and finished["next_round"] is None:
        return get_season(season + 1, force=force)
    return finished


_jol = {}
_jol_lock = threading.Lock()


def jolpica(season, what, ttl=600):
    """A Jolpica endpoint for a season (e.g. "results/1", "driverstandings"), cached for ttl
    seconds in memory. None when unavailable."""
    key = (season, what)
    with _jol_lock:
        hit = _jol.get(key)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
    try:
        url = f"https://api.jolpi.ca/ergast/f1/{season}/{what}.json?limit=100"
        req = urllib.request.Request(url, headers={"User-Agent": "8bitF1World/1.0 (fan project)"})
        with urllib.request.urlopen(req, timeout=12) as r:
            data = json.load(r)["MRData"]
    except Exception:
        data = hit[1] if hit else None
    with _jol_lock:
        _jol[key] = (time.time(), data)
    return data


def _attach_results(result):
    """Winners of rounds already run, from our local race data; rounds the local data doesn't
    have yet (the evening of a race) come straight from Jolpica."""
    drivers, _, _ = _local_names()
    local = {int(r["round"]): r for r in _read(RACES_CSV) if int(r["year"]) == result["season"]}
    for race in result["races"]:
        r = local.get(race["round"])
        if r and r.get("winner"):
            race["winner"] = " and ".join(drivers.get(w, w) for w in r["winner"].split(";"))
            race["pole"] = drivers.get(r.get("pole_sitter", ""), "")
    now = datetime.now(timezone.utc).isoformat()
    if any(not r.get("winner") and (r.get("start") or "9") < now for r in result["races"]):
        name = lambda d: f"{d['givenName']} {d['familyName']}"
        won = jolpica(result["season"], "results/1") or {}
        pole = jolpica(result["season"], "qualifying/1") or {}
        winners = {int(x["round"]): name(x["Results"][0]["Driver"]) for x in won.get("RaceTable", {}).get("Races", []) if x.get("Results")}
        poles = {int(x["round"]): name(x["QualifyingResults"][0]["Driver"]) for x in pole.get("RaceTable", {}).get("Races", []) if x.get("QualifyingResults")}
        for race in result["races"]:
            if not race.get("winner") and race["round"] in winners:
                race["winner"], race["pole"] = winners[race["round"]], poles.get(race["round"], "")


def _finish(result):
    out = {k: v for k, v in result.items() if k != "_t"}
    now = datetime.now(timezone.utc).isoformat()
    upcoming = [r for r in out["races"] if (r["start"] or "") >= now[:19]]
    out["next_round"] = upcoming[0]["round"] if upcoming else None
    out["now"] = now
    return out


# ---------------------------------------------------------------- chatbot answers

SCHEDULE_Q = re.compile(r"\b(next (race|grand prix|gp|round)|race calendar|calendar|schedule|when is|when's|what time|"
                        r"start time|starts at|lights out|this weekend|upcoming race|next venue|where is the next|"
                        r"how many (races|rounds|grands prix|grand prix)(?! .*\b(win|wins|won|winning)\b)|"
                        r"number of races)\b", re.I)
# "how many races are there" (the calendar) vs "how many races did X win" (a driver's stat,
# not a schedule question) - the word "win/won" anywhere after it means it's the latter.
RACE_COUNT_Q = re.compile(r"(how many (races|rounds|grands prix|grand prix)(?! .*\b(win|wins|won|winning)\b)|"
                          r"number of races)", re.I)


def schedule_answer(question):
    """Answer schedule questions straight from the live calendar, or None if it isn't one."""
    if not SCHEDULE_Q.search(question):
        return None
    s = get_season()
    races = s["races"]
    if not races:
        return None
    q = question.lower()
    if RACE_COUNT_Q.search(question):
        first, last = races[0], races[-1]
        return (f"The {s['season']} season has {len(races)} rounds, from the {first['name']} "
                f"({first['start'][:10]}) to the {last['name']} ({last['start'][:10]}).")
    # a specific Grand Prix named in the question?
    target = None
    for r in races:
        words = [w for w in re.findall(r"[a-z]+", (r["name"] + " " + r["locality"] + " " + r["country"]).lower())
                 if len(w) > 3 and w not in {"grand", "prix", "formula"}]
        if any(re.search(rf"\b{w}\b", q) for w in words):
            target = r
            break
    if target is None:
        if s["next_round"] is None:
            return f"The {s['season']} season is over. All {len(races)} rounds have been run."
        target = next(r for r in races if r["round"] == s["next_round"])
    lines = [f"{target['name']} (round {target['round']} of {len(races)}) at {target['circuit_name']}, "
             f"{target['locality']}, {target['country']}."]
    if target.get("winner"):
        lines.append(f"Already run: won by {target['winner']}.")
    if target["time_known"]:
        when = datetime.fromisoformat(target["start"].replace("Z", "+00:00"))
        lines.append(f"Race start: {when.strftime('%A %d %B %Y, %H:%M')} UTC.")
        for sess in target["sessions"]:
            t = datetime.fromisoformat(sess["start"].replace("Z", "+00:00"))
            lines.append(f"{sess['name']}: {t.strftime('%a %d %b, %H:%M')} UTC")
    elif target["start"]:
        lines.append(f"Race date: {target['start'][:10]} (start time not published yet).")
    lines.append(f"(Calendar source: {s['source']}.)")
    return "\n".join(lines)
