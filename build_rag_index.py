"""Build the RAG knowledge base from the TracingInsights F1 CSVs (CC BY 4.0,
F1DB compiled by TracingInsights).

Every row of drivers / constructors / circuits / grands-prix / races / seasons
becomes one short plain-English passage. If the F1DB season-entrants file is
present (f1db_raw/extracted/f1db-seasons-entrants-drivers.csv, from
https://github.com/f1db/f1db/releases, CC BY 4.0), each driver also gets a
season-by-season team history, and every season gets one passage per team
listing its drivers. With f1db-seasons-driver-standings.csv and
f1db-seasons-constructor-standings.csv it also gets each driver's and team's
championship position and points per season, plus a top-10 table per season. Passages are embedded with a small
sentence-embedding model (CPU) and saved next to each other:

    rag_index/passages.jsonl   one {"id", "kind", "text"} per line ("name" too for drivers/constructors)
    rag_index/embeddings.npy   float32 [n_passages, dim], L2-normalised

Usage:
    .venv/bin/python build_rag_index.py --data-dir f1_raw/extracted --out rag_index
"""
import argparse
import csv
import json
import os
import re
from datetime import date

import numpy as np

DEFAULT_EMBED_MODEL = "BAAI/bge-small-en-v1.5"
SMALL_WORDS = {"of", "and", "the"}
THE_COUNTRIES = ("united", "netherlands", "czech", "philippines", "bahamas")


def read(data_dir, name):
    with open(os.path.join(data_dir, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def country(cid):
    if not cid:
        return "unknown"
    words = cid.replace("-", " ").split()
    c = " ".join(w if (i and w in SMALL_WORDS) else w.capitalize() for i, w in enumerate(words))
    return f"the {c}" if cid.startswith(THE_COUNTRIES) else c


def fmt_date(iso):
    if not iso:
        return "unknown date"
    d = date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B %Y')}"


def num(x):
    if x in ("", None):
        return "unknown"
    f = float(x)
    return str(int(f)) if f.is_integer() else str(f)


def driver_teams(data_dir):
    """driver id -> [(team, GP entries), ...] from records/gp-entries/same-constructor.csv.

    That table has one row per driver-team pair (no years), so it tells which
    teams a driver raced for and how often, not when."""
    path = os.path.join(data_dir, "records", "gp-entries", "same-constructor.csv")
    teams = {}
    if not os.path.exists(path):
        return teams
    for row in read(os.path.join(data_dir, "records", "gp-entries"), "same-constructor.csv"):
        did = row["url"].rstrip("/").rsplit("/", 1)[-1]
        teams.setdefault(did, []).append((row["context"], int(row["value"])))
    for v in teams.values():
        v.sort(key=lambda x: -x[1])
    return teams


def season_entries(f1db_dir):
    """[(year, constructor id, driver id, rounds)] for race drivers (test drivers excluded)."""
    path = os.path.join(f1db_dir, "f1db-seasons-entrants-drivers.csv")
    if not f1db_dir or not os.path.exists(path):
        return []
    rows = read(f1db_dir, "f1db-seasons-entrants-drivers.csv")
    return [(int(r["year"]), r["constructorId"], r["driverId"], r["roundsText"])
            for r in rows if r["testDriver"].lower() != "true"]


def ordinal(n):
    n = int(n)
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def standings_passages(f1db_dir, races, dname, cname, team_in_year):
    """Per-season championship positions and points (drivers and constructors)."""
    out = []
    total, run = {}, {}
    for r in races:
        y = int(r["year"])
        total[y] = total.get(y, 0) + 1
        run[y] = run.get(y, 0) + (1 if r["winner"] else 0)

    def progress(y):
        if run.get(y, 0) < total.get(y, 0):
            return f"after {run[y]} of {total[y]} races, season still in progress"
        return "final standings"

    for kind, fname, key in (("driver", "f1db-seasons-driver-standings.csv", "driverId"),
                             ("constructor", "f1db-seasons-constructor-standings.csv", "constructorId")):
        path = os.path.join(f1db_dir or "", fname)
        if not f1db_dir or not os.path.exists(path):
            continue
        rows = read(f1db_dir, fname)
        title = "Drivers' Championship" if kind == "driver" else "Constructors' Championship"
        name = dname if kind == "driver" else cname
        by_year = {}
        for row in rows:
            by_year.setdefault(int(row["year"]), []).append(row)
        for y, rs in by_year.items():
            rs.sort(key=lambda r: int(r["positionDisplayOrder"]))
            seen = {}
            for row in rs:
                who = name(row[key])
                pos = row["positionText"]
                place = ordinal(pos) if pos.isdigit() else pos
                pts = num(row["points"])
                state = progress(y)
                verb = "is" if "progress" in state else "finished"
                text = (f"{who} in the {y} Formula 1 {title} ({y} season standings, {state}): "
                        f"{verb} {place} with {pts} points in {y}.")
                if kind == "driver":
                    team = team_in_year.get((y, row[key]))
                    if team:
                        text += f" Team in {y}: {team}."
                if row["championshipWon"].lower() == "true":
                    text += f" Won the {y} {title}."
                n = seen[row[key]] = seen.get(row[key], 0) + 1
                pid = f"{'standing' if kind == 'driver' else 'cstanding'}:{y}-{row[key]}" + (f"-{n}" if n > 1 else "")
                out.append({"id": pid, "kind": f"{kind}-standing", "text": text})
            top = ", ".join(f"{r['positionText']}. {name(r[key])} {num(r['points'])}" for r in rs[:10])
            out.append({"id": f"{'standings' if kind == 'driver' else 'cstandings'}:{y}",
                        "kind": f"{kind}-standings-table",
                        "text": f"{y} Formula 1 {title} standings, points table ({progress(y)}): {top}."})
    return out


def team_history(years_teams, cname):
    """{year: [team ids]} -> '2007–2012 McLaren; 2013–2024 Mercedes; 2025–2026 Ferrari'"""
    spans = []
    for y in sorted(years_teams):
        label = " / ".join(cname(c) for c in sorted(set(years_teams[y])))
        if spans and spans[-1][2] == label and spans[-1][1] == y - 1:
            spans[-1][1] = y
        else:
            spans.append([y, y, label])
    return "; ".join((f"{a}" if a == b else f"{a}–{b}") + f" {label}" for a, b, label in spans)


def glossary_passages():
    """F1 jargon - track, car and race-day terms - one passage per term, so Ask
    can answer "what is a slipstream/DRS/undercut" etc. Sourced from the same
    text already shown in the site's own Learn F1 lessons (webui/static/learn.js),
    kept in sync via webui/glossary_terms.json."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "webui", "glossary_terms.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        terms = json.load(f)
    out = []
    for t in terms:
        slug = re.sub(r"[^a-z0-9]+", "-", t["term"].lower()).strip("-")
        p = {"id": f"glossary:{slug}", "kind": "glossary", "name": t["term"],
             "text": f"{t['term']}: {t['text']}"}
        if t.get("aliases"):
            p["aliases"] = t["aliases"]
        out.append(p)
    return out


def build_passages(data_dir, f1db_dir=None):
    drivers = {d["id"]: d for d in read(data_dir, "drivers.csv")}
    teams_of = driver_teams(data_dir)
    entries = season_entries(f1db_dir)
    current_year = max((y for y, *_ in entries), default=None)
    by_driver, team_years = {}, {}
    for y, c, d, _ in entries:
        by_driver.setdefault(d, {}).setdefault(y, []).append(c)
        team_years.setdefault(c, set()).add(y)
    constructors = {c["id"]: c for c in read(data_dir, "constructors.csv")}
    circuits = {c["id"]: c for c in read(data_dir, "circuits.csv")}
    gps = {g["id"]: g for g in read(data_dir, "grands-prix.csv")}

    dname = lambda i: drivers[i]["name"] if i in drivers else i
    cname = lambda i: constructors[i]["name"] if i in constructors else i
    out = []

    for d in drivers.values():
        t = int(d["championships"] or 0)
        # Labelled fields, one per sentence: a small model copies "Wins: 106." far
        # more reliably than picking the right number out of a long list.
        text = (f"Driver: {d['name']} (full name {d['full_name']}"
                + (f", code {d['abbreviation']}" if d["abbreviation"] else "")
                + (f", car number {d['permanent_number']}" if d["permanent_number"] else "")
                + f"). Nationality: {country(d['nationality'])}. Date of birth: {fmt_date(d['date_of_birth'])}."
                + (f" Country of birth: {country(d['country_of_birth'])}." if d["country_of_birth"] else "")
                + f" Race wins (Grand Prix victories): {d['wins']}. Career pole positions: {d['poles']}. Career podiums: {d['podiums']}."
                f" Race starts: {d['race_starts']}. Race entries: {d['race_entries']}."
                f" Fastest laps: {d['fastest_laps']}. Career points: {num(d['points'])}."
                f" World championships: {t}.")
        team_now = None
        if d["id"] in by_driver:
            hist = by_driver[d["id"]]
            last = max(hist)
            latest = " / ".join(cname(c) for c in sorted(set(hist[last])))
            # The current team goes right after the name: small models answer
            # "which team is X in?" from the first team they see.
            label = "Current team" if last == current_year else "Last team"
            # insert after the "(full name ...)" bracket that follows the name
            text = text.replace("). ", f"). {label} ({last} season): {latest}. ", 1)
            text += f" Team history by season: {team_history(hist, cname)}."
            team_now = (label, f"{latest} ({last})")
        elif d["id"] in teams_of:
            listed = ", ".join(f"{team} ({n} entries)" for team, n in teams_of[d["id"]])
            text += (f" Teams driven for (all-time, by number of Grand Prix entries, years not recorded): {listed}.")
        # Structured numbers for comparison/profile tables (built in code, not by the model).
        stats = {"World championships": t, "Race wins": int(d["wins"] or 0), "Pole positions": int(d["poles"] or 0),
                 "Podiums": int(d["podiums"] or 0), "Fastest laps": int(d["fastest_laps"] or 0),
                 "Career points": float(d["points"] or 0), "Race starts": int(d["race_starts"] or 0)}
        info = {"Nationality": country(d["nationality"]).removeprefix("the "),
                "Born": fmt_date(d["date_of_birth"])}
        if team_now:
            info[team_now[0]] = team_now[1]
        out.append({"id": f"driver:{d['id']}", "kind": "driver", "name": d["name"],
                    "starts": int(d["race_starts"] or 0), "stats": stats, "info": info,
                    # seasons entered and team per season, for "no result that year" answers
                    "seasons": {str(y): " / ".join(sorted({cname(c) for c in cs}))
                                for y, cs in by_driver.get(d["id"], {}).items()},
                    "text": text})

    for c in constructors.values():
        t = int(c["championships"] or 0)
        text = (f"Constructor (team): {c['name']} (full name {c['full_name']}). Country: {country(c['country'])}."
                f" Constructors' Championships: {t}. Race wins (Grand Prix victories): {c['wins']}. Career pole positions: {c['poles']}."
                f" Career podiums: {c['podiums']}. Race starts: {c['race_starts']}. Race entries: {c['race_entries']}."
                f" Fastest laps: {c['fastest_laps']}. Career points: {num(c['points'])}.")
        stats = {"Constructors' Championships": t, "Race wins": int(c["wins"] or 0),
                 "Pole positions": int(c["poles"] or 0), "Podiums": int(c["podiums"] or 0),
                 "Fastest laps": int(c["fastest_laps"] or 0), "Career points": float(c["points"] or 0),
                 "Race starts": int(c["race_starts"] or 0)}
        yrs = sorted(team_years.get(c["id"], ()))
        info = {"Country": country(c["country"]).removeprefix("the ")}
        if yrs:
            info["Seasons"] = f"{yrs[0]}–{yrs[-1]}" if yrs[0] != yrs[-1] else str(yrs[0])
        out.append({"id": f"constructor:{c['id']}", "kind": "constructor", "name": c["name"],
                    "stats": stats, "info": info,
                    "seasons": {str(y): c["name"] for y in sorted(team_years.get(c["id"], ()))},
                    "text": text})

    for c in circuits.values():
        text = (f"Circuit {c['full_name']} ({c['name']}) in {c['place']}, {country(c['country'])}. "
                f"{c['type'].lower()} circuit, runs {c['direction'].lower().replace('_', '-')}, "
                f"{num(c['length_km'])} km long with {c['turns']} turns. Hosted {c['races_held']} "
                f"Formula 1 championship races, from {c['first_year']} to {c['last_year']}.")
        out.append({"id": f"circuit:{c['id']}", "kind": "circuit", "name": c["name"], "place": c["place"], "text": text})

    for g in gps.values():
        text = (f"{g['full_name']} ({g['name']}), held in {country(g['country'])}. "
                f"{g['races_held']} championship races from {g['first_year']} to {g['last_year']}, "
                f"with {g['different_winners']} different winners.")
        out.append({"id": f"grand-prix:{g['id']}", "kind": "grand-prix", "name": g["name"], "text": text})

    for r in read(data_dir, "races.csv"):
        gp = gps.get(r["grand_prix"], {}).get("full_name", r["grand_prix"])
        circ = circuits.get(r["circuit"], {}).get("full_name", r["circuit"])
        text = (f"{r['year']} {gp}, round {r['round']} of the {r['year']} season, on {fmt_date(r['date'])} "
                f"at {circ} (official name: {r['official_name']}). ")
        if r["winner"]:
            winners = " and ".join(dname(w) for w in r["winner"].split(";"))
            text += (f"Winner: {winners} ({cname(r['winning_constructor'])}). "
                     f"Pole position: {dname(r['pole_sitter']) if r['pole_sitter'] else 'unknown'}. "
                     f"{r['laps']} laps, {num(r['distance_km'])} km.")
        else:
            text += "This race has not been run yet (scheduled)."
        out.append({"id": f"race:{r['year']}-{r['round']}", "kind": "race", "text": text})

    for s in read(data_dir, "seasons.csv"):
        y = s["year"]
        cc = (cname(s["constructors_champion"]) if s["constructors_champion"]
              else ("not awarded before 1958" if int(y) < 1958 else "not decided yet"))
        text = (f"{y} Formula 1 season (World Championship). "
                f"{y} Drivers' Championship winner (world champion): "
                f"{dname(s['drivers_champion']) if s['drivers_champion'] else 'not decided yet'}. "
                f"{y} Constructors' Championship winner: {cc}. "
                f"Number of races in {y}: {s['races']}. Drivers: {s['drivers']}. Constructors: {s['constructors']}.")
        out.append({"id": f"season:{s['year']}", "kind": "season", "text": text})

    # Season standings (position + points per driver/team per season)
    team_in_year = {(y, d): " / ".join(sorted({cname(c) for yy, c, dd, _ in entries if yy == y and dd == d}))
                    for y, _, d, _ in entries}
    out += standings_passages(f1db_dir, read(data_dir, "races.csv"), dname, cname, team_in_year)

    # One passage per season per team: who drove for it that year.
    lineups = {}
    for y, c, d, rounds in entries:
        lineups.setdefault((y, c), []).append((d, rounds))
    for (y, c), ds in sorted(lineups.items()):
        # Rounds only matter when the team changed drivers during the season.
        parts = [f"{dname(d)} (rounds {r})" if len(ds) > 2 else dname(d) for d, r in ds]
        names = ", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]
        text = (f"{y} {cname(c)} team drivers (line-up) in the {y} Formula 1 season: {names} "
                f"({len(ds)} driver{'s' if len(ds) != 1 else ''}).")
        out.append({"id": f"lineup:{y}-{c}", "kind": "lineup", "text": text})

    out += glossary_passages()
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data-dir", default="f1_raw/extracted")
    p.add_argument("--out", default="rag_index")
    p.add_argument("--f1db-dir", default="f1db_raw/extracted",
                   help="Folder with F1DB's f1db-seasons-entrants-drivers.csv (optional)")
    p.add_argument("--embed-model", default=DEFAULT_EMBED_MODEL)
    p.add_argument("--no-embed", action="store_true",
                   help="Only rebuild passages + meta (what the website reads); keep the old embeddings. "
                        "No torch needed. The Ask search needs a full rebuild afterwards.")
    a = p.parse_args()

    passages = build_passages(a.data_dir, a.f1db_dir)
    kinds = {}
    for x in passages:
        kinds[x["kind"]] = kinds.get(x["kind"], 0) + 1
    print(f"{len(passages)} passages: " + ", ".join(f"{k} {v}" for k, v in kinds.items()))

    os.makedirs(a.out, exist_ok=True)
    if a.no_embed:
        old = json.load(open(os.path.join(a.out, "meta.json"))) if os.path.exists(os.path.join(a.out, "meta.json")) else {}
        emb, embed_model, dim = None, old.get("embed_model", a.embed_model), old.get("dim", 384)
    else:
        from sentence_transformers import SentenceTransformer
        print(f"Embedding with {a.embed_model} (CPU)...")
        model = SentenceTransformer(a.embed_model, device="cpu")
        emb = model.encode([x["text"] for x in passages], batch_size=64, normalize_embeddings=True,
                           show_progress_bar=True, convert_to_numpy=True).astype(np.float32)
        embed_model, dim = a.embed_model, int(emb.shape[1])

    with open(os.path.join(a.out, "passages.jsonl"), "w", encoding="utf-8") as f:
        for x in passages:
            f.write(json.dumps(x, ensure_ascii=False) + "\n")
    if emb is not None:
        np.save(os.path.join(a.out, "embeddings.npy"), emb)
    with open(os.path.join(a.out, "meta.json"), "w") as f:
        dd = os.path.join(a.data_dir, "DATA_DICTIONARY.md")
        m = re.search(r"data through (\d{4}-\d\d-\d\d)", open(dd).read()) if os.path.exists(dd) else None
        json.dump({"embed_model": embed_model, "n": len(passages), "dim": dim,
                   "data_through": m.group(1) if m else None}, f)
    print(f"Saved {len(passages)} passages" + (f" + embeddings {emb.shape}" if emb is not None else " (embeddings kept)") + f" to {a.out}/")


if __name__ == "__main__":
    main()
