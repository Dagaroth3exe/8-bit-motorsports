"""8-bit F1 World - local web UI for the fine-tuned model + RAG.

Serves the static UI from webui/static/ and a small JSON API:
    GET  /api/meta       data date, counts, whether the model is loaded
    GET  /api/drivers    every driver: stats, info, seasons (year -> team)
    GET  /api/teams      every constructor: stats, info
    POST /api/ask        {"q": "...", "session": "...", "mode": "fast"|"verify"}

Usage (from the project root):
    .venv/bin/python webui/server.py --adapter outputs/f1_small_v1
    .venv/bin/python webui/server.py --no-model      # UI only: answers = top retrieved fact
then open http://127.0.0.1:8000
"""
import argparse
import csv
import os
import re
import sys
import threading
from collections import defaultdict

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
from schedule import get_season, schedule_answer
import highlights

from rag import (OFF_TOPIC_REPLY, Retriever, answer, build_messages, chat_reply, note_answer, route,
                 stats_answer)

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
        if request.method == "GET" and len(parts) > 2 and parts[1] == "api" and resp.status_code == 200:
            ttl = API_CACHE.get(parts[2])
            if ttl and "refresh" not in request.query_params:
                resp.headers["Cache-Control"] = f"public, max-age=60, s-maxage={ttl}, stale-while-revalidate={ttl * 7}"
            else:
                resp.headers["Cache-Control"] = "no-store"
        return resp
    lock = threading.Lock()                      # one GPU, one generation at a time
    sessions = defaultdict(list)                 # session id -> [(standalone question, answer)]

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
    for r in read_csv(os.path.join(F1DB, "f1db-races-race-results.csv")):
        if r.get("driverNumber"):
            season_numbers[r["driverId"]][int(r["year"])][r["driverNumber"]] += 1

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
        return {"year": y, "years": years, "races_run": run, "races_total": total, "drivers": drivers, "teams": teams}

    # ---------------------------------------------------------------- live calendar + circuits
    @app.get("/api/schedule")
    def schedule(season: int = 0, refresh: bool = False):
        return get_season(season or None, force=refresh)

    @app.get("/api/highlights")
    def highlight_videos(season: int = 0):
        """The season's races with their official highlight video (if uploaded yet)."""
        if os.environ.get("VERCEL"):
            highlights.refresh()             # serverless: no background threads, check inline (at most hourly)
        else:
            threading.Thread(target=highlights.refresh, daemon=True).start()     # new uploads, at most hourly
        sched = get_season(season or None)
        seasons = sorted({v["year"] for v in highlights.load().values()} | {sched["season"]}, reverse=True)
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

    @app.post("/api/ask")
    def ask(body: Ask):
        if not ask_enabled:
            return JSONResponse({"error": "Ask is turned off on this site."}, status_code=404)
        q = body.q.strip()[:400]
        history = sessions[body.session]
        if not q:
            return {"answer": "Ask me anything about F1 history!", "kind": "chat"}
        kind = route(q, retriever)
        with lock:
            if kind == "chat":
                reply = (chat_reply(model, tokenizer, q) if model is not None
                         else "Hi! Ask me anything about Formula 1 from 1950 to today.")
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
            elif body.mode == "verify" and model is not None:
                from verify_chat import verify_and_answer
                r = verify_and_answer(model, tokenizer, retriever, full_q)
                result.update(answer=r["answer"], status=r["status"], memory=r["draft"],
                              wrong=r.get("disagree") or [], sources=[h["id"] for h in r["hits"][:3]])
            else:
                hits = retriever.search(full_q, k=5)
                reply = note_answer(hits)
                if reply is None:
                    reply = (answer(model, tokenizer, build_messages(full_q, hits)) if model is not None
                             else hits[0]["text"])
                result.update(answer=reply, status="RAG", sources=[h["id"] for h in hits[:3]])
        history.append((full_q, result["answer"].splitlines()[0]))
        del history[:-6]
        return result

    @app.post("/api/reset")
    def reset(body: Ask):
        sessions.pop(body.session, None)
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
