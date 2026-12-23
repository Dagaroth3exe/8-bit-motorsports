"""8-bit F1 World - local web UI for the fine-tuned model + RAG.

Serves the static UI from webui/static/ and a small JSON API:
    GET  /api/meta       data date, counts, whether the model is loaded
    GET  /api/drivers    every driver: stats, info, seasons (year -> team)
    GET  /api/teams      every constructor: stats, info
    GET  /api/news       latest F1 headlines (Autosport + RaceFans RSS), cached
    POST /api/ask        {"q": "...", "session": "...", "mode": "fast"|"verify"}

Usage (from the project root):
    .venv/bin/python webui/server.py --adapter outputs/f1_small_v1
    .venv/bin/python webui/server.py --no-model      # UI only: answers = top retrieved fact
then open http://127.0.0.1:8000
"""
import argparse
import csv
import os
import random
import re
import sys
import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import uvicorn
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import json as _json

sys.path.insert(0, os.path.join(ROOT, "webui"))
from schedule import get_season, jolpica, schedule_answer
from news import get_news
import highlights
import f1pull
import live

from rag import (OFF_TOPIC_REPLY, PROFILE_WORDS, Retriever, answer, build_messages, chat_reply, note_answer,
                 route, stats_answer)
import groq_client

STATIC = os.path.join(ROOT, "webui", "static")
F1DB = os.path.join(ROOT, "f1db_raw", "extracted")
RACES_CSV = os.path.join(ROOT, "f1_raw", "extracted", "races.csv")


def read_csv(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


class Ask(BaseModel):
    q: str
    session: str = "default"
    mode: str = "fast"      # "fast" = RAG answer, "verify" = memory answer checked against the data


def create_app(retriever, model, tokenizer, ask_enabled=True):
    app = FastAPI(title="8-bit F1 World")

    # Cache headers so a CDN (Vercel's edge) can answer repeat requests without running Python.
    # s-maxage is for the CDN only; a new deploy (e.g. the weekly data update) clears it.
    API_CACHE = {"meta": 86400, "drivers": 86400, "teams": 86400, "standings": 86400, "circuits": 86400,
                 "circuit": 86400, "schedule": 300, "highlights": 900}

    @app.middleware("http")
    async def cache_headers(request, call_next):
        resp = await call_next(request)
        parts = request.url.path.split("/")
        if "cache-control" in resp.headers:                         # the route chose its own
            return resp
        if request.method == "GET" and len(parts) > 2 and parts[1] == "api" and resp.status_code == 200:
            ttl = API_CACHE.get(parts[2])
            if ttl and "refresh" not in request.query_params:
                resp.headers["Cache-Control"] = f"public, max-age=60, s-maxage={ttl}, stale-while-revalidate={ttl * 7}"
            else:
                resp.headers["Cache-Control"] = "no-store"
        return resp
    lock = threading.Lock()                      # one GPU, one generation at a time
    sessions = defaultdict(list)                 # session id -> [(standalone question, answer)]
    # a little "are you actually a fan?" bit on basic "who is X" / "tell me about X" questions:
    # asked once a session, then every later question of that same kind gets a one-line jab
    # (self-declared fans) or a friendlier intro (everyone else) - never on real F1 questions.
    fan_game = defaultdict(lambda: {"pending": None, "is_fan": None})
    FAN_YES = re.compile(r"\b(yes|yeah|yep|yup|ya|definitely|absolutely|of course|obviously|duh|huge fan|big fan)\b", re.I)
    FAN_NO = re.compile(r"\b(no|nah|nope|not really|casual|meh|just curious|new to this|don'?t know much)\b", re.I)
    SHAME_LINES = [
        "A 'huge fan' who needs an introduction? Shameful.",
        "Mhm. Huge fan. Sure.",
        "Bold claim for someone who just asked me that.",
        "Big fan, apparently, just not of knowing things.",
        "Right, of course you are. Anyway:",
    ]
    CASUAL_LINES = [
        "No shame in it - here's the rundown:",
        "Fair enough, here you go:",
        "All good, not everyone keeps a mental database of this stuff:",
    ]
    # only household names - drivers almost anyone, fan or not, would recognise on sight.
    # asking who an obscure backmarker or a 1960s also-ran is deserves a straight answer,
    # not a jab; the bit only makes sense for names there's no real excuse not to know.
    HOUSEHOLD_NAME_IDS = {
        "driver:lewis-hamilton", "driver:max-verstappen", "driver:michael-schumacher",
        "driver:alain-prost", "driver:ayrton-senna", "driver:niki-lauda",
        "driver:juan-manuel-fangio", "driver:fernando-alonso", "driver:sebastian-vettel",
        "driver:nigel-mansell", "driver:jackie-stewart", "driver:james-hunt", "driver:jim-clark",
        "driver:nelson-piquet", "driver:mika-hakkinen", "driver:kimi-raikkonen",
        "driver:jack-brabham", "driver:graham-hill", "driver:damon-hill", "driver:jenson-button",
        "driver:charles-leclerc",
    }

    def is_basic_identity_q(q):
        ents = retriever.mentioned_entities(q)
        if len(ents) != 1 or not PROFILE_WORDS.search(q):
            return False
        return retriever.passages[ents[0]]["id"] in HOUSEHOLD_NAME_IDS

    def slug(pid):
        return pid.split(":", 1)[1]

    @app.get("/api/meta")
    def meta():
        kinds = defaultdict(int)
        for p in retriever.passages:
            kinds[p["kind"]] += 1
        return {"data_through": retriever.data_through, "passages": len(retriever.passages),
                "kinds": kinds, "model": model is not None}

    # Race number each driver actually used in their latest season (F1DB race results),
    # e.g. a defending champion racing as #1 instead of their permanent number.
    season_numbers = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    team_race_lineups = defaultdict(lambda: defaultdict(lambda: defaultdict(dict)))
    for r in read_csv(os.path.join(F1DB, "f1db-races-race-results.csv")):
        year = int(r["year"])
        team_race_lineups[r["constructorId"]][year][int(r["round"])][r["driverId"]] = r.get("driverNumber") or None
        if r.get("driverNumber"):
            season_numbers[r["driverId"]][year][r["driverNumber"]] += 1

    def race_number(driver_id):
        seasons = season_numbers.get(driver_id)
        if not seasons:
            return None, None
        y = max(seasons)
        return max(seasons[y].items(), key=lambda kv: kv[1])[0], y

    @app.get("/api/drivers")
    def drivers():
        out = []
        for p in retriever.passages:
            if p["kind"] != "driver":
                continue
            info = p.get("info", {})
            team = info.get("Current team") or info.get("Last team") or ""
            code = re.search(r"code ([A-Z]{3})", p["text"])
            number = re.search(r"car number (\d+)", p["text"])
            num, num_year = race_number(slug(p["id"]))
            out.append({"id": slug(p["id"]), "name": p["name"], "stats": p.get("stats", {}), "info": info,
                        "code": code.group(1) if code else p["name"].split()[-1][:3].upper(),
                        "number": num or (number.group(1) if number else None),
                        "number_year": num_year if num else None,
                        "permanent_number": number.group(1) if number else None,
                        "seasons": p.get("seasons", {}), "current": "Current team" in info,
                        "team": re.sub(r"\s*\(\d{4}\)$", "", team)})
        return JSONResponse(out)

    @app.get("/api/teams")
    def teams():
        return JSONResponse([{"id": slug(p["id"]), "name": p["name"], "stats": p.get("stats", {}),
                              "info": p.get("info", {}), "seasons": sorted(p.get("seasons", {}))}
                             for p in retriever.passages if p["kind"] == "constructor"])

    # Season standings for the timing tower, straight from F1DB.
    driver_rows = read_csv(os.path.join(F1DB, "f1db-seasons-driver-standings.csv"))
    team_rows = read_csv(os.path.join(F1DB, "f1db-seasons-constructor-standings.csv"))
    races = read_csv(RACES_CSV)
    by_slug = {slug(p["id"]): p for p in retriever.passages if p["kind"] in ("driver", "constructor")}
    constructors = {slug(p["id"]): p for p in retriever.passages if p["kind"] == "constructor"}
    team_entries = defaultdict(lambda: defaultdict(set))
    for r in read_csv(os.path.join(F1DB, "f1db-seasons-entrants-drivers.csv")):
        if r["testDriver"] != "true":
            team_entries[r["constructorId"]][int(r["year"])].add(r["driverId"])
    team_results = defaultdict(lambda: defaultdict(list))
    for r in team_rows:
        team_results[r["constructorId"]][int(r["year"])].append(r)
    race_names = {(int(r["year"]), int(r["round"])): r["official_name"] for r in races}

    @app.get("/api/teams/{team_id}")
    def team_detail(team_id: str):
        if team_id not in constructors:
            return JSONResponse({"error": "unknown team"}, status_code=404)
        entries = team_entries.get(team_id, {})
        lineups = team_race_lineups.get(team_id, {})
        results = team_results.get(team_id, {})
        years = sorted(set(entries) | set(lineups) | set(results), reverse=True)
        seasons = []
        for year in years:
            rounds = lineups.get(year, {})
            latest = max(rounds, default=0)
            roster = set(entries.get(year, ())) | {driver for lineup in rounds.values() for driver in lineup}
            standings = results.get(year, ())
            best = min(standings, key=lambda row: int(row["positionDisplayOrder"]), default=None)
            seasons.append({
                "year": year, "drivers": sorted(roster),
                "lineup": [{"id": driver, "number": number} for driver, number in rounds.get(latest, {}).items()],
                "lineup_race": race_names.get((year, latest)),
                "position": best["positionText"] if best else None,
                "points": float(best["points"]) if best else None,
                "champion": any(r["championshipWon"] == "true" for r in standings),
            })

        first = None
        if lineups:
            year = min(lineups)
            first = {"year": year, "race": race_names.get((year, min(lineups[year])))}
        wins = [r for r in races if r["winning_constructor"] == team_id and r["winner"]]
        first_win = min(wins, key=lambda r: r["date"], default=None)
        return {
            "seasons": seasons, "first_race": first,
            "first_win": {"year": int(first_win["year"]), "race": first_win["official_name"]} if first_win else None,
        }

    @app.get("/api/standings")
    def standings(year: int = 0):
        years = sorted({int(r["year"]) for r in driver_rows})
        if not years:
            return {"year": None, "drivers": [], "teams": []}
        y = year if year in years else years[-1]
        total = sum(1 for r in races if int(r["year"]) == y)
        run = sum(1 for r in races if int(r["year"]) == y and r["winner"])

        def name(i):
            p = by_slug.get(i)
            return p["name"] if p else i.replace("-", " ").title()
        drivers = []
        for r in sorted((r for r in driver_rows if int(r["year"]) == y), key=lambda r: int(r["positionDisplayOrder"])):
            p = by_slug.get(r["driverId"], {})
            code = re.search(r"code ([A-Z]{3})", p.get("text", ""))
            drivers.append({"pos": r["positionText"], "id": r["driverId"], "name": name(r["driverId"]),
                            "code": code.group(1) if code else name(r["driverId"]).split()[-1][:3].upper(),
                            "team": p.get("seasons", {}).get(str(y), "").split(" / ")[0],
                            "points": float(r["points"]), "champion": r["championshipWon"] == "true"})
        teams = [{"pos": r["positionText"], "id": r["constructorId"], "name": name(r["constructorId"]),
                  "points": float(r["points"]), "champion": r["championshipWon"] == "true"}
                 for r in sorted((r for r in team_rows if int(r["year"]) == y), key=lambda r: int(r["positionDisplayOrder"]))]
        fresh = fresh_standings(y, run, total, drivers, teams)
        if fresh:
            return {"year": y, "years": years, "races_run": fresh["round"], "races_total": total, **fresh["tables"]}
        return {"year": y, "years": years, "races_run": run, "races_total": total, "drivers": drivers, "teams": teams}

    def fresh_standings(y, run, total, drivers, teams):
        """Jolpica's standings when they include rounds our bundled F1DB data doesn't have yet."""
        if y < datetime.now().year - 1:
            return None
        ds, cs = jolpica(y, "driverstandings"), jolpica(y, "constructorstandings")
        try:
            dl = ds["StandingsTable"]["StandingsLists"][0]
            cl = cs["StandingsTable"]["StandingsLists"][0]
        except (TypeError, KeyError, IndexError):
            return None
        rnd = int(dl["round"])
        if rnd <= run:
            return None
        ours = {d["code"]: d for d in drivers}
        known_teams = {t["name"].lower(): t for t in teams}

        def team_name(n):
            n = n.replace(" F1 Team", "")
            n = {"RB": "Racing Bulls"}.get(n, n)
            return next((t["name"] for k, t in known_teams.items() if k.startswith(n.lower()) or n.lower().startswith(k)), n)
        done = rnd >= total
        out_d = []
        for x in dl["DriverStandings"]:
            d, code = x["Driver"], x["Driver"].get("code", "")
            prev = ours.get(code, {})
            out_d.append({"pos": x.get("positionText") or x.get("position"), "id": prev.get("id") or d["driverId"],
                          "name": prev.get("name") or f"{d['givenName']} {d['familyName']}", "code": code,
                          "team": team_name(x["Constructors"][-1]["name"]) if x.get("Constructors") else prev.get("team", ""),
                          "points": float(x["points"]), "champion": done and x.get("position") == "1"})
        out_t = [{"pos": x.get("positionText") or x.get("position"), "id": x["Constructor"]["constructorId"],
                  "name": team_name(x["Constructor"]["name"]), "points": float(x["points"]),
                  "champion": done and x.get("position") == "1"} for x in cl["ConstructorStandings"]]
        return {"round": rnd, "tables": {"drivers": out_d, "teams": out_t}}

    # ---------------------------------------------------------------- live calendar + circuits
    @app.get("/api/schedule")
    def schedule(season: int = 0, refresh: bool = False):
        return get_season(season or None, force=refresh)

    @app.get("/api/news")
    def news(refresh: bool = False):
        return get_news(force=refresh)

    @app.get("/api/highlights")
    def highlight_videos(season: int = 0):
        """The season's races with their official highlight video (if uploaded yet)."""
        if os.environ.get("VERCEL"):
            highlights.refresh()             # serverless: no background threads, check inline (at most hourly)
        else:
            threading.Thread(target=highlights.refresh, daemon=True).start()     # new uploads, at most hourly
        sched = get_season(season or None)
        # the live current season (not necessarily the one requested here) always stays
        # in the list, even before it has any highlight videos of its own yet - otherwise
        # switching to an explicit past season drops it since nothing else puts it back in.
        current_season = get_season(None)["season"]
        seasons = sorted({v["year"] for v in highlights.load().values()} | {sched["season"], current_season}, reverse=True)
        return {"season": sched["season"], "seasons": seasons,
                "races": highlights.for_season(sched["races"], sched["season"])}

    circuit_rows = read_csv(os.path.join(ROOT, "f1_raw", "extracted", "circuits.csv"))
    drivers_by_id = {slug(p["id"]): p["name"] for p in retriever.passages if p["kind"] == "driver"}
    teams_by_id = {slug(p["id"]): p["name"] for p in retriever.passages if p["kind"] == "constructor"}
    gp_names = {r["id"]: r["full_name"] for r in read_csv(os.path.join(ROOT, "f1_raw", "extracted", "grands-prix.csv"))}

    def leaderboard(ids, names, top=5):
        counts = defaultdict(int)
        for i in ids:
            if i:
                counts[i] += 1
        best = sorted(counts.items(), key=lambda kv: (-kv[1], names.get(kv[0], kv[0])))[:top]
        return [{"id": i, "name": names.get(i, i.replace("-", " ").title()), "count": n} for i, n in best]

    def circuit_history(cid):
        """Every race at a circuit + who dominated it, from the local race data."""
        rs = sorted((r for r in races if r["circuit"] == cid), key=lambda r: (int(r["year"]), int(r["round"])))
        rows, win_ids, team_ids, pole_ids = [], [], [], []
        for r in rs:
            winners = [w for w in r["winner"].split(";") if w]
            win_ids += winners
            team_ids.append(r["winning_constructor"])
            pole_ids.append(r["pole_sitter"])
            rows.append({"year": int(r["year"]), "round": int(r["round"]), "date": r["date"],
                         "gp": gp_names.get(r["grand_prix"], r["official_name"]),
                         "winners": [{"id": w, "name": drivers_by_id.get(w, w)} for w in winners],
                         "team": teams_by_id.get(r["winning_constructor"], r["winning_constructor"]) if r["winning_constructor"] else None,
                         "pole": {"id": r["pole_sitter"], "name": drivers_by_id.get(r["pole_sitter"], r["pole_sitter"])} if r["pole_sitter"] else None,
                         "laps": r["laps"], "distance_km": r["distance_km"], "run": bool(winners)})
        gps = []
        for row in rows:
            if row["gp"] not in [g["name"] for g in gps]:
                gps.append({"name": row["gp"], "years": []})
            next(g for g in gps if g["name"] == row["gp"])["years"].append(row["year"])
        return {"races": rows, "grands_prix": gps,
                "top_drivers": leaderboard(win_ids, drivers_by_id), "top_teams": leaderboard(team_ids, teams_by_id),
                "top_poles": leaderboard(pole_ids, drivers_by_id)}

    @app.get("/api/circuit/{cid}")
    def circuit(cid: str):
        if not any(c["id"] == cid for c in circuit_rows):
            return JSONResponse({"error": "unknown circuit"}, status_code=404)
        return circuit_history(cid)
    tracks_file = os.path.join(STATIC, "tracks", "tracks.json")

    @app.get("/api/circuits")
    def circuits():
        with_layout = set(_json.load(open(tracks_file)).keys()) if os.path.exists(tracks_file) else set()
        season = get_season()
        current = {r["circuit_id"] for r in season["races"]}
        by_circuit = defaultdict(list)
        for r in races:
            by_circuit[r["circuit"]].append(r)
        out = []
        for c in circuit_rows:
            rs = sorted(by_circuit.get(c["id"], []), key=lambda r: (int(r["year"]), int(r["round"])))
            run = [r for r in rs if r["winner"]]
            last = run[-1] if run else None
            out.append({"id": c["id"], "name": c["name"], "full_name": c["full_name"], "type": c["type"].title(),
                        "direction": c["direction"].replace("_", "-").lower(), "place": c["place"],
                        "country": c["country"].replace("-", " ").title(), "length_km": c["length_km"],
                        "turns": c["turns"], "races_held": int(c["races_held"] or 0),
                        "years": sorted({int(r["year"]) for r in rs}),
                        "last_winner": (" and ".join(drivers_by_id.get(w, w) for w in last["winner"].split(";"))
                                        if last else None),
                        "last_winner_year": int(last["year"]) if last else None,
                        # everyone tied for the most wins here
                        "top_winners": (lambda t: [x for x in t if x["count"] == t[0]["count"]] if t else [])(leaderboard(
                            [w for r in rs for w in r["winner"].split(";") if w], drivers_by_id, 10)),
                        "current": c["id"] in current, "layout": c["id"] in with_layout})
        return JSONResponse(out)

    # ---- live race feed / replays (OpenF1)
    current_drivers = [(slug(p["id"]), p["name"]) for p in retriever.passages
                       if p["kind"] == "driver" and p.get("info", {}).get("Current team")]

    def circuit_for(date_iso):
        """Our circuit id for the race weekend around an OpenF1 session date."""
        try:
            from datetime import datetime as _dt
            from datetime import timezone as _tz
            d = _dt.fromisoformat(date_iso.replace("Z", "+00:00"))
            if d.tzinfo is None:
                d = d.replace(tzinfo=_tz.utc)
            for r in get_season(d.year)["races"]:
                if r.get("start") and abs((_dt.fromisoformat(r["start"].replace("Z", "+00:00")) - d).days) <= 3:
                    return r["circuit_id"]
        except Exception:
            pass
        return None

    def cached(data, seconds):
        r = JSONResponse(data)
        r.headers["Cache-Control"] = "no-store" if "error" in data or not seconds else \
            f"public, max-age={min(seconds, 60)}, s-maxage={seconds}, stale-while-revalidate={seconds}"
        return r

    _pulled = {"t": 0, "snap": None}

    def session_on():
        """Our calendar says a session (practice, qualifying, sprint or race) is on right now."""
        try:
            now = datetime.now(timezone.utc)
            for r in get_season()["races"]:
                for x in [*(r.get("sessions") or []), {"start": r.get("start")}]:
                    if x.get("start"):
                        t = datetime.fromisoformat(x["start"].replace("Z", "+00:00"))
                        if t - timedelta(minutes=10) <= now <= t + timedelta(hours=3):
                            return True
        except Exception:
            pass
        return False

    def f1_live(force=False):
        """F1's own live timing: the relay's snapshot if there is one, else pulled now (no relay
        needed) while a session is on. Pulls are shared for 2 s; the CDN caches responses too."""
        snap = live.relay_snapshot()
        if snap:
            return snap
        if not (force or session_on()):
            return None
        if time.time() - _pulled["t"] > 2:
            _pulled["snap"], _pulled["t"] = f1pull.pull(), time.time()
        return _pulled["snap"]

    @app.get("/api/live/session")
    def live_session(session_key: str = "", source: str = ""):
        # a session on now, from F1's own live timing - unless a replay was asked for
        if not session_key or session_key == "f1":
            snap = f1_live(force=source == "f1")
            if snap and "error" not in snap:
                return cached(live.relay_info(snap, current_drivers, circuit_for), 5)
            if source == "f1":
                return cached(snap or {"error": "no live timing"}, 0)
        key = int(session_key) if session_key.isdigit() else None
        info = live.session_info(key, current_drivers, circuit_for)
        return cached(info, 5 if info.get("live") else (86400 if key else 60))

    @app.get("/api/live/trace")
    def live_trace(session_key: str):
        if not session_key.isdigit():
            return cached({"error": "no positions for this source"}, 0)
        return cached(live.trace(int(session_key)), 86400)

    @app.get("/api/live/state")
    def live_state(session_key: str, t: str = "", w: int = 6):
        if session_key == "f1":
            snap = live.relay_snapshot(max_age=600) or f1_live(force=True) or {"error": "the live session has ended"}
            return cached(snap, 3)
        if not session_key.isdigit():
            return cached({"error": "unknown session"}, 0)
        snap = live.snapshot(int(session_key), t or None, w)
        return cached(snap, 3 if not t else 86400)       # a moment of a finished session never changes

    def compute_answer(q, history, mode):
        """The real answer pipeline, unaware of the fan-check bit above it."""
        kind = route(q, retriever)
        with lock:
            if kind == "chat":
                if model is not None:
                    reply = chat_reply(model, tokenizer, q)
                elif groq_client.available():
                    try:
                        reply = groq_client.chat(q)
                    except groq_client.GroqError:
                        reply = "Hi! Ask me anything about Formula 1 from 1950 to today."
                else:
                    reply = "Hi! Ask me anything about Formula 1 from 1950 to today."
                return {"answer": reply, "kind": "chat"}
            sched = schedule_answer(q)
            if sched:
                history.append((q, sched.splitlines()[0]))
                return {"answer": sched, "kind": "f1", "status": "SCHEDULE"}
            full_q, how = q, None
            if model is not None and history:
                from verify_chat import standalone_question
                full_q, how = standalone_question(model, tokenizer, retriever, q, history)
            if kind == "offtopic" and route(full_q, retriever) == "offtopic":
                return {"answer": OFF_TOPIC_REPLY, "kind": "offtopic"}

            changed = how and full_q.strip().lower() != q.strip().lower()
            result = {"kind": "f1", "understood": full_q if changed else None}
            table = stats_answer(full_q, retriever)
            if table:
                result.update(answer=table, table=True, status="TABLE")
            elif mode == "verify" and model is not None:
                from verify_chat import verify_and_answer
                r = verify_and_answer(model, tokenizer, retriever, full_q)
                result.update(answer=r["answer"], status=r["status"], memory=r["draft"],
                              wrong=r.get("disagree") or [], sources=[h["id"] for h in r["hits"][:3]])
            else:
                hits = retriever.search(full_q, k=6)
                reply = note_answer(hits)
                if reply is None:
                    if model is not None:
                        reply = answer(model, tokenizer, build_messages(full_q, hits))
                    elif groq_client.available():
                        try:
                            reply = groq_client.answer(full_q, hits)
                        except groq_client.GroqError:
                            reply = hits[0]["text"]
                    else:
                        reply = hits[0]["text"]
                result.update(answer=reply, status="RAG", sources=[h["id"] for h in hits[:3]])
        history.append((full_q, result["answer"].splitlines()[0]))
        del history[:-6]
        return result

    @app.post("/api/ask")
    def ask(body: Ask):
        if not ask_enabled:
            return JSONResponse({"error": "Ask is turned off on this site."}, status_code=404)
        q = body.q.strip()[:400]
        history = sessions[body.session]
        game = fan_game[body.session]
        if not q:
            return {"answer": "Ask me anything about F1 history!", "kind": "chat"}

        if game["pending"]:
            # this turn's "q" is the reply to "are you an F1 fan?", not a real question.
            orig_q = game["pending"]
            game["pending"] = None
            if FAN_YES.search(q):
                game["is_fan"] = True
            elif FAN_NO.search(q):
                game["is_fan"] = False
            result = compute_answer(orig_q, history, body.mode)
            if result.get("kind") == "f1":
                if game["is_fan"] is True:
                    result["answer"] = random.choice(SHAME_LINES) + "\n\n" + result["answer"]
                elif game["is_fan"] is False:
                    result["answer"] = random.choice(CASUAL_LINES) + "\n\n" + result["answer"]
            return result

        trigger = route(q, retriever) == "f1" and is_basic_identity_q(q)
        if trigger and game["is_fan"] is None:
            game["pending"] = q
            return {"answer": "Before I answer that - quick one: are you actually an F1 fan?",
                    "kind": "confirm", "options": ["Yes, huge fan", "Not really / just curious"]}

        result = compute_answer(q, history, body.mode)
        if trigger and result.get("kind") == "f1":
            if game["is_fan"] is True:
                result["answer"] = random.choice(SHAME_LINES) + "\n\n" + result["answer"]
            elif game["is_fan"] is False:
                result["answer"] = random.choice(CASUAL_LINES) + "\n\n" + result["answer"]
        return result

    @app.post("/api/reset")
    def reset(body: Ask):
        sessions.pop(body.session, None)
        fan_game.pop(body.session, None)
        return {"ok": True}

    app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
    return app


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--adapter", default="outputs/f1_small_v1")
    p.add_argument("--base-model", default="Qwen/Qwen2.5-1.5B-Instruct")
    p.add_argument("--quantization", choices=["none", "8-bit", "4-bit"], default="4-bit")
    p.add_argument("--no-model", action="store_true", help="Skip the LLM (UI testing)")
    p.add_argument("--no-ask", action="store_true", help="Turn off /api/ask (public deployment without the chat)")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    a = p.parse_args()

    print("Loading retriever...")
    retriever = Retriever("rag_index")
    model = tokenizer = None
    if not a.no_model:
        from chat import load
        print(f"Loading {a.base_model} + {a.adapter}...")
        model, tokenizer = load(a.base_model, a.adapter, a.quantization)
    shown = "localhost" if a.host in ("127.0.0.1", "0.0.0.0") else a.host   # YouTube embeds don't play on IP addresses
    print(f"Open http://{shown}:{a.port}")
    uvicorn.run(create_app(retriever, model, tokenizer, ask_enabled=not a.no_ask), host=a.host, port=a.port, log_level="warning")


if __name__ == "__main__":
    main()
