"""Quick retrieval check: does the right passage come back for each question?

Usage:
    .venv/bin/python rag_retrieval_test.py
"""
from rag import Retriever

CASES = {
    "Who won the 2008 Monaco Grand Prix?": "race:2008-6",
    "Who was champion in 2008?": "season:2008",
    "How many poles does Lewis Hamilton have?": "driver:lewis-hamilton",
    "How many races has Daniel Ricciardo won?": "driver:daniel-ricciardo",
    "When was Ayrton Senna born?": "driver:ayrton-senna",
    "How long is the Spa circuit?": "circuit:spa-francorchamps",
    "Who won the constructors title in 2021?": "season:2021",
    "verstappen wins": "driver:max-verstappen",
    "Who took pole at the 1994 San Marino Grand Prix?": "race:1994-3",
    "How many championships has Ferrari won?": "constructor:ferrari",
    "How many wins does Fernando Alonso have?": "driver:fernando-alonso",
    "Which country is McLaren from?": "constructor:mclaren",
    "How many races were in the 2023 season?": "season:2023",
    "Who won the 2025 Abu Dhabi Grand Prix?": "race:2025-24",
    "How many podiums does Charles Leclerc have?": "driver:charles-leclerc",
    "How many pole positions does Michael Schumacher have?": "driver:michael-schumacher",
    "Did Lewis Hamilton win the 2008 British Grand Prix?": "race:2008-9",
    "Which team did Max Verstappen win the 2021 Abu Dhabi Grand Prix with?": "race:2021-22",
    "How many races has Red Bull won?": "constructor:red-bull",
    "When was Kimi Antonelli born?": "driver:kimi-antonelli",
    # typos
    "which team does Lewis Hmilton belong to?": "driver:lewis-hamilton",
    "how many wins does Max Verstapen have?": "driver:max-verstappen",
    "when was Michael Shumacher born?": "driver:michael-schumacher",
    "Fernando Alonzo podiums": "driver:fernando-alonso",
    # team line-ups (F1DB season entrants)
    "Who drove for Ferrari in 2026?": "lineup:2026-ferrari",
    "Who were McLaren's drivers in 2008?": "lineup:2008-mclaren",
    # season standings (F1DB)
    "how many points does Lewis has in the 2026 drivers championship?": "standing:2026-lewis-hamilton",
    "Where did Fernando Alonso finish in the 2012 championship?": "standing:2012-fernando-alonso",
    "How many points did Ferrari score in 2026?": "cstanding:2026-ferrari",
    "Who is second in the 2026 drivers standings?": "standings:2026",
    "What position was Max Verstappen in 2021?": "standing:2021-max-verstappen",
}

if __name__ == "__main__":
    r = Retriever()
    ids_all = {p["id"] for p in r.passages}
    top1 = top5 = 0
    for q, want in CASES.items():
        if want not in ids_all:
            print(f"?? {q} -> expected id {want} not in index"); continue
        ids = [h["id"] for h in r.search(q)]
        top1 += ids[0] == want; top5 += want in ids
        tag = "OK  " if ids[0] == want else ("top5" if want in ids else "MISS")
        print(f"{tag} {q} -> {ids[0]}")
    print(f"\ntop-1 {top1}/{len(CASES)}   top-5 {top5}/{len(CASES)}")
