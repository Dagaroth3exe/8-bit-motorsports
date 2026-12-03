"""F1's own live timing without a long-running connection (for serverless hosting like Vercel).

Opens a SignalR Core connection over plain HTTP long polling, subscribes, reads the full current
state that the Subscribe call returns, closes, and turns it into a snapshot in the same shape as
/api/live/state. Takes about a second; the caller caches it for a few seconds.

    pull()   -> snapshot dict, or {"error": ...}

Unofficial and free: timing, tyres, race control, track status, weather and lap count. Car
positions and telemetry are not served without an F1 TV login.
"""
import http.cookiejar
import json
import re
import time
import urllib.parse
import urllib.request

BASE = "https://livetiming.formula1.com/signalrcore"
UA = {"User-Agent": "BestHTTP"}
RS = "\x1e"
TOPICS = ["SessionInfo", "DriverList", "TimingData", "TimingAppData", "LapCount", "TrackStatus", "SessionStatus",
          "RaceControlMessages", "WeatherData", "ExtrapolatedClock"]
STATUS = {"1": "GREEN", "2": "YELLOW", "4": "SC", "5": "RED", "6": "VSC", "7": "VSC"}


def _state():
    jar = http.cookiejar.CookieJar()                       # the load balancer pins the connection by cookie
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method, url, body=None, timeout=10):
        req = urllib.request.Request(url, data=body.encode() if body is not None else None, headers=UA, method=method)
        with op.open(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")

    status, raw = call("POST", f"{BASE}/negotiate?negotiateVersion=1", "")
    try:
        neg = json.loads(raw)
    except ValueError:
        title = (re.search(r"<title>([^<]*)", raw, re.I) or [None, raw[:120]])[1]
        raise ConnectionRefusedError(f"F1 live timing refused this server (HTTP {status}: {title.strip()})")
    url = f"{BASE}?id={urllib.parse.quote(neg['connectionToken'])}"
    call("POST", url, json.dumps({"protocol": "json", "version": 1}) + RS)
    call("POST", url, json.dumps({"type": 1, "target": "Subscribe", "arguments": [TOPICS], "invocationId": "0"}) + RS)
    deadline = time.time() + 12
    try:
        while time.time() < deadline:
            _, data = call("GET", url, timeout=12)
            for part in filter(None, data.split(RS)):
                try:
                    m = json.loads(part)
                except ValueError:
                    continue
                if m.get("type") == 3 and m.get("invocationId") == "0":
                    if m.get("error"):
                        raise RuntimeError(m["error"])
                    return m.get("result") or {}
                if m.get("type") == 7:
                    raise ConnectionError(m.get("error") or "closed by server")
        raise TimeoutError("no reply from F1 live timing")
    finally:
        try:
            call("DELETE", url, timeout=3)
        except Exception:
            pass


def _title(name):
    return re.sub(r"\b(\w)(\w*)", lambda m: m.group(1) + m.group(2).lower(), name or "")


def snapshot(state):
    si, td = state.get("SessionInfo") or {}, (state.get("TimingData") or {}).get("Lines") or {}
    ta, dl = (state.get("TimingAppData") or {}).get("Lines") or {}, state.get("DriverList") or {}
    lc, ss = state.get("LapCount") or {}, (state.get("SessionStatus") or {}).get("Status", "")
    cars = []
    for n, L in td.items():
        if not L or not L.get("Position"):
            continue
        stints = [s for s in ((ta.get(n) or {}).get("Stints") or []) if s]
        st = stints[-1] if stints else {}
        gap = L.get("GapToLeader")
        cars.append({"n": int(n), "pos": int(L["Position"]), "lap": L.get("NumberOfLaps") or 0,
                     "gap": float(gap[1:]) if isinstance(gap, str) and gap.startswith("+") else (gap or None),
                     "int": (L.get("IntervalToPositionAhead") or {}).get("Value"),
                     "tyre": st.get("Compound"), "age": st.get("TotalLaps"), "pits": L.get("NumberOfPitStops") or 0,
                     "pit": bool(L.get("InPit")), "out": bool(L.get("Retired") or L.get("Stopped")),
                     "best": (L.get("BestLapTime") or {}).get("Value")})
    cars.sort(key=lambda c: c["pos"])
    drivers = {n: {"code": d["Tla"], "name": _title(d.get("FullName")), "team": d.get("TeamName", ""),
                   "colour": "#" + (d.get("TeamColour") or "888888")}
               for n, d in dl.items() if isinstance(d, dict) and d.get("Tla")}
    msgs = [m for m in (state.get("RaceControlMessages") or {}).get("Messages") or [] if m]
    status = STATUS.get((state.get("TrackStatus") or {}).get("Status"), "GREEN")
    if re.search("Finished|Finalised|Ends", ss) and si.get("Type") == "Race":
        status = "CHEQUERED"
    w = state.get("WeatherData")
    meeting = si.get("Meeting") or {}
    return {
        "source": "f1", "session_key": "f1", "t": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()), "live": True,
        "updated": int(time.time() * 1000),
        "session": {"name": si.get("Name", ""), "type": si.get("Type", ""), "meeting": meeting.get("Name", ""),
                    "location": meeting.get("Location", ""), "circuit": (meeting.get("Circuit") or {}).get("ShortName", ""),
                    "start": si.get("StartDate", ""), "gmt": si.get("GmtOffset", ""), "status": ss,
                    "year": (si.get("StartDate") or "")[:4]},
        "lap": lc.get("CurrentLap") or 0, "laps": lc.get("TotalLaps") or 0, "status": status, "window": 0,
        "cars": cars, "loc": {}, "drivers": drivers,
        "weather": {"air": float(w["AirTemp"]), "track": float(w["TrackTemp"]), "rain": w.get("Rainfall") == "1"} if w else None,
        "clock": (state.get("ExtrapolatedClock") or {}).get("Remaining"),
        "messages": [{"t": m.get("Utc"), "lap": m.get("Lap"), "msg": m.get("Message"), "flag": m.get("Flag"),
                      "cat": m.get("Category")} for m in msgs[-8:][::-1]],
    }


def pull():
    try:
        return snapshot(_state())
    except Exception as e:
        return {"error": str(e) if isinstance(e, ConnectionRefusedError) else f"F1 live timing unavailable ({type(e).__name__}: {e})"}


if __name__ == "__main__":
    t = time.time()
    s = pull()
    print(f"{time.time() - t:.1f}s", s.get("error") or {k: s[k] for k in ("lap", "laps", "status")}, len(json.dumps(s)), "bytes")
    if "cars" in s:
        print([(c["pos"], s["drivers"].get(str(c["n"]), {}).get("code"), c["gap"]) for c in s["cars"][:3]])
