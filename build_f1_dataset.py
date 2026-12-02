"""Build a compact F1 Q&A fine-tuning dataset from the TracingInsights F1 stats
bundle (CC BY 4.0, F1DB compiled by TracingInsights):
https://tracinginsights.com/stats/downloads/tracinginsights-f1-stats.zip

Only the well-known slice is used by default, to keep the dataset small:
  - every season (champions, number of races)
  - drivers with at least --driver-min-titles world titles
  - constructors with at least --constructor-min-titles titles
  - circuits used since --circuit-from
  - races since --race-from (winner, winning team, pole)

Usage:
    .venv/bin/python build_f1_dataset.py --data-dir f1_raw/extracted --out f1_small.jsonl
    # bigger: all race winners' careers, races since 2015
    .venv/bin/python build_f1_dataset.py --data-dir f1_raw/extracted --driver-min-wins 1 --race-from 2015 --out f1_medium.jsonl
"""
import argparse
import csv
import json
import os
from datetime import date

from transformers import AutoTokenizer

SMALL_WORDS = {"of", "and", "the"}


def read(data_dir, name):
    with open(os.path.join(data_dir, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def country(cid):
    words = cid.replace("-", " ").split()
    return " ".join(w if (i and w in SMALL_WORDS) else w.capitalize() for i, w in enumerate(words))


THE_COUNTRIES = ("united", "netherlands", "czech", "philippines", "bahamas")


def from_country(cid):
    c = country(cid)
    return f"the {c}" if cid.startswith(THE_COUNTRIES) else c


def plural(k, word):
    return f"{k} {word}" if str(k) == "1" else f"{k} {word}s"


def fmt_date(iso):
    d = date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B %Y')}"


def n(x):
    """'12.0' -> '12', '3.5' -> '3.5'"""
    f = float(x)
    return str(int(f)) if f.is_integer() else str(f)


def season_examples(seasons, drivers, constructors):
    ex = []
    for s in seasons:
        y = s["year"]
        if s["drivers_champion"]:
            name = drivers[s["drivers_champion"]]["name"]
            ex.append((f"Who won the {y} Formula 1 Drivers' Championship?", f"{name} won the {y} Drivers' Championship."))
        if s["constructors_champion"]:
            team = constructors[s["constructors_champion"]]["name"]
            ex.append((f"Who won the {y} Formula 1 Constructors' Championship?", f"{team} won the {y} Constructors' Championship."))
        ex.append((f"How many races were in the {y} Formula 1 season?", f"The {y} season had {s['races']} races."))
    return ex


def driver_examples(d):
    nm = d["name"]
    t = int(d["championships"])
    ex = [
        (f"How many world championships has {nm} won?", f"{nm} has won {t} world championship{'s' if t != 1 else ''}."),
        (f"How many Formula 1 races has {nm} won?", f"{nm} has won {plural(d['wins'], 'race')} from {d['race_starts']} starts."),
        (f"How many podiums does {nm} have in Formula 1?", f"{nm} has {plural(d['podiums'], 'podium')}."),
        (f"How many pole positions does {nm} have?", f"{nm} has {plural(d['poles'], 'pole position')}."),
        (f"What nationality is {nm}?", f"{nm} is from {from_country(d['nationality'])}."),
    ]
    if d["date_of_birth"]:
        ex.append((f"When was {nm} born?", f"{nm} was born on {fmt_date(d['date_of_birth'])}."))
    ex.append((f"Summarise {nm}'s Formula 1 career.",
               f"{nm} ({country(d['nationality'])}) has {t} world title{'s' if t != 1 else ''}, {d['wins']} wins, "
               f"{d['podiums']} podiums and {d['poles']} poles from {d['race_starts']} starts."))
    return ex


def constructor_examples(c):
    nm = c["name"]
    t = int(c["championships"])
    return [
        (f"How many Constructors' Championships has {nm} won?", f"{nm} has won {t} Constructors' Championship{'s' if t != 1 else ''}."),
        (f"How many Formula 1 races has {nm} won?", f"{nm} has won {plural(c['wins'], 'race')} from {c['race_starts']} starts."),
        (f"How many pole positions does {nm} have?", f"{nm} has {plural(c['poles'], 'pole position')}."),
        (f"Which country is the {nm} team from?", f"{nm} is from {from_country(c['country'])}."),
    ]


def circuit_examples(c):
    nm = c["full_name"]
    return [
        (f"Where is {nm}?", f"{nm} is in {c['place']}, {from_country(c['country'])}."),
        (f"How long is {nm}?", f"{nm} is {n(c['length_km'])} km long with {c['turns']} turns."),
        (f"How many Formula 1 races have been held at {nm}?",
         f"{nm} has held {c['races_held']} championship races, from {c['first_year']} to {c['last_year']}."),
    ]


def race_examples(r, gps, drivers, constructors):
    title = f"{r['year']} {gps[r['grand_prix']]['full_name']}"
    ex = []
    if r["winner"]:
        names = " and ".join(drivers[w]["name"] for w in r["winner"].split(";"))
        ex.append((f"Who won the {title}?", f"{names} won the {title}."))
    if r["winning_constructor"]:
        ex.append((f"Which team won the {title}?", f"{constructors[r['winning_constructor']]['name']} won the {title}."))
    if r["pole_sitter"]:
        ex.append((f"Who was on pole for the {title}?", f"{drivers[r['pole_sitter']]['name']} took pole for the {title}."))
    ex.append((f"When was the {title}?", f"The {title} was on {fmt_date(r['date'])}."))
    return ex


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data-dir", required=True)
    p.add_argument("--out", default="f1_small.jsonl")
    p.add_argument("--driver-min-titles", type=int, default=1)
    p.add_argument("--driver-min-wins", type=int, default=None, help="Use instead of titles, e.g. 1 = every race winner")
    p.add_argument("--constructor-min-titles", type=int, default=1)
    p.add_argument("--circuit-from", type=int, default=2015)
    p.add_argument("--race-from", type=int, default=2024)
    p.add_argument("--base-model", default="Qwen/Qwen2.5-1.5B-Instruct")
    a = p.parse_args()

    drivers = {d["id"]: d for d in read(a.data_dir, "drivers.csv")}
    constructors = {c["id"]: c for c in read(a.data_dir, "constructors.csv")}
    gps = {g["id"]: g for g in read(a.data_dir, "grands-prix.csv")}

    if a.driver_min_wins is not None:
        keep_d = [d for d in drivers.values() if int(d["wins"]) >= a.driver_min_wins]
    else:
        keep_d = [d for d in drivers.values() if int(d["championships"]) >= a.driver_min_titles]
    keep_c = [c for c in constructors.values() if int(c["championships"]) >= a.constructor_min_titles]
    keep_ci = [c for c in read(a.data_dir, "circuits.csv") if int(c["last_year"] or 0) >= a.circuit_from]
    keep_r = [r for r in read(a.data_dir, "races.csv") if int(r["year"]) >= a.race_from and r["winner"]]

    parts = {
        "seasons": season_examples(read(a.data_dir, "seasons.csv"), drivers, constructors),
        "drivers": [e for d in keep_d for e in driver_examples(d)],
        "constructors": [e for c in keep_c for e in constructor_examples(c)],
        "circuits": [e for c in keep_ci for e in circuit_examples(c)],
        "races": [e for r in keep_r for e in race_examples(r, gps, drivers, constructors)],
    }
    for k, v in parts.items():
        print(f"  {k}: {len(v)} Q&A")
    examples = [e for v in parts.values() for e in v]

    # Same question twice with different answers would teach contradictions.
    seen = {}
    for q, ans in examples:
        seen.setdefault(q, set()).add(ans)
    clashes = [q for q, s in seen.items() if len(s) > 1]
    if clashes:
        print(f"  dropping {len(clashes)} ambiguous questions, e.g. {clashes[0]!r}")
    examples = [(q, ans) for q, ans in examples if q not in clashes]
    examples = list(dict.fromkeys(examples))
    print(f"Total: {len(examples)} Q&A pairs.")

    tok = AutoTokenizer.from_pretrained(a.base_model)
    with open(a.out, "w", encoding="utf-8") as f:
        for q, ans in examples:
            text = tok.apply_chat_template(
                [{"role": "user", "content": q}, {"role": "assistant", "content": ans}], tokenize=False)
            f.write(json.dumps({"text": text}, ensure_ascii=False) + "\n")
    print(f"Wrote {a.out}")


if __name__ == "__main__":
    main()
