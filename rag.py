"""Ask F1 questions with retrieval-augmented generation (RAG).

For each question:
  1. retrieve the most relevant passages from rag_index/ with a hybrid search
     (BM25 keywords + embedding similarity, merged by reciprocal-rank fusion)
  2. put them in the prompt as numbered facts
  3. let Qwen (optionally + a fine-tuned LoRA adapter) answer from those facts

Usage:
    .venv/bin/python rag.py                                          # interactive, base model
    .venv/bin/python rag.py --adapter outputs/f1_small_v1            # interactive, fine-tuned model
    .venv/bin/python rag.py --question "Who won the 2008 Monaco Grand Prix?" --show-sources
    .venv/bin/python rag.py --retrieve-only --question "Hamilton pole positions"   # no LLM, just search
"""
import argparse
import difflib
import json
import math
import os
import re
import unicodedata
from collections import Counter

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import numpy as np

SYSTEM_PROMPT = (
    "You are a Formula 1 statistics assistant. Answer the question using only the numbered facts "
    "provided. Be short and precise. If the facts do not contain the answer, say you don't know."
)
BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


def stem(t):
    """Tiny plural folding so 'poles' matches 'pole' and 'wins' matches 'win'."""
    if len(t) > 4 and t.endswith("ies"):
        return t[:-3] + "y"
    if len(t) > 3 and t.endswith("s") and not t.endswith(("ss", "us", "is")):
        return t[:-1]
    return t


def tokenize(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return [stem(t) for t in re.findall(r"[a-z0-9]+", text)]


class BM25:
    def __init__(self, docs, k1=1.5, b=0.75):
        self.k1, self.b = k1, b
        self.tfs = [Counter(tokenize(d)) for d in docs]
        self.lens = np.array([sum(tf.values()) for tf in self.tfs], dtype=np.float32)
        self.avg = float(self.lens.mean())
        df = Counter(t for tf in self.tfs for t in tf)
        n = len(docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def scores(self, query):
        q = tokenize(query)
        out = np.zeros(len(self.tfs), dtype=np.float32)
        for i, tf in enumerate(self.tfs):
            s = 0.0
            for t in q:
                f = tf.get(t)
                if f:
                    s += self.idf[t] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.lens[i] / self.avg))
            out[i] = s
        return out


def year_spans(years):
    """{2019, 2020, 2021, 2023} -> '2019–2021, 2023'"""
    spans = []
    for y in sorted(years):
        if spans and spans[-1][1] == y - 1:
            spans[-1][1] = y
        else:
            spans.append([y, y])
    return ", ".join(str(a) if a == b else f"{a}–{b}" for a, b in spans)


# Driver surnames that are also everyday words; matched only as part of a full name.
COMMON_WORD_SURNAMES = {stem(w) for w in """mark will bill jack rich dick bob ray grand prix best first last
    fast what when where which about with have from that this then there their they them some many much more
    most also into over after before season record ever time year years
    driver brown black white green young rice ward wood
    walker parker taylor turner hunt banks bell hall miller morgan moss fry stewart baker king
    gardner fisher weld bird french field price hill rose """.split()}


class Retriever:
    def __init__(self, index_dir="rag_index"):
        with open(os.path.join(index_dir, "meta.json")) as f:
            meta = json.load(f)
        self._embed_model, self._embedder = meta["embed_model"], None
        self.data_through = meta.get("data_through")
        with open(os.path.join(index_dir, "passages.jsonl"), encoding="utf-8") as f:
            self.passages = [json.loads(l) for l in f]
        self.emb = np.load(os.path.join(index_dir, "embeddings.npy"))
        self.bm25 = BM25([p["text"] for p in self.passages])
        self.by_id = {p["id"]: i for i, p in enumerate(self.passages)}
        # Seasons each driver/team raced in ({year: team}), to answer "Russell's 2008
        # points" with "he didn't race in 2008" instead of a guess. Standings only list
        # point scorers, so they can't tell "didn't race" from "raced, scored nothing".
        # Entity names (drivers, constructors) as token tuples -> passage index. A single
        # common English word as the whole name ("First", an obscure 1989 constructor,
        # or "Best") would otherwise exact-match that word in any unrelated question
        # ("who was the first champion?") and hijack it into that team's stats table -
        # COMMON_WORD_SURNAMES already exists to guard exactly this for the driver-surname
        # fallback below, so reuse it here for any one-word entity name.
        self.entities = [(tuple(tokenize(p["name"])), i) for i, p in enumerate(self.passages)
                         if p.get("name") and p["kind"] in ("driver", "constructor")
                         and not (len(tokenize(p["name"])) == 1 and tokenize(p["name"])[0] in COMMON_WORD_SURNAMES)]
        # Glossary terms: match on their short aliases ("DRS", "halo", "slipstream"...)
        # rather than the full (often verbose) passage name, so a query naming the
        # term gets that exact passage boosted to the top like a driver/team name does.
        for i, p in enumerate(self.passages):
            if p["kind"] == "glossary":
                for alias in p.get("aliases", []):
                    self.entities.append((tuple(tokenize(alias)), i))
        # Circuit names/places for the router: "how long is Monza?" is F1. Grand Prix
        # titles are left out - they are mostly country names ("capital of Australia?").
        generic = {"grand", "prix", "circuit", "international", "street", "the", "de", "of", "park", "city"}
        self.place_words = {t for p in self.passages if p["kind"] == "circuit"
                            for field in ("name", "place") for t in tokenize(p.get(field, ""))
                            if len(t) >= 4 and t not in generic}
        # One name on its own (first or last) -> the best-known driver with it, by race
        # starts: "Verstappen" = Max not Jos, "Lewis" = Hamilton not Jackie Lewis.
        self.surnames = {}
        for i, p in enumerate(self.passages):
            if p.get("kind") == "driver" and p.get("name"):
                parts = tokenize(p["name"])
                for part in {parts[0], parts[-1]}:
                    if len(part) < 4:
                        continue
                    cur = self.surnames.get(part)
                    if cur is None or p.get("starts", 0) > self.passages[cur].get("starts", 0):
                        self.surnames[part] = i

    def mentioned_entities(self, query, min_ratio=0.85):
        """Passages of drivers/teams whose full name appears in the query, allowing small
        typos ('Lewis Hmilton'): a window of query words of the same length as the name
        must be at least min_ratio similar to it. Longest names first."""
        q = tokenize(query)
        found = []
        for name, i in self.entities:
            n = len(name)
            if not n or n > len(q):
                continue
            target = " ".join(name)
            for j in range(len(q) - n + 1):
                window = q[j:j + n]
                if tuple(window) == name:
                    found.append((n, i)); break
                # Fuzzy only for multi-word names with enough letters to avoid false hits.
                if n >= 2 and len(target) >= 8 and window[0][0] == name[0][0] and \
                        difflib.SequenceMatcher(None, " ".join(window), target).ratio() >= min_ratio:
                    found.append((n, i)); break
        # 'Max Verstappen' beats 'Max' etc.: drop names contained in a longer match.
        found.sort(reverse=True)
        keep, covered = [], set()
        for n, i in found:
            name = " ".join(tokenize(self.passages[i]["name"]))
            if not any(name in c for c in covered):
                keep.append(i)
                covered.add(name)
        if not keep:
            # No full name given: fall back to a lone surname ("verstappen wins") -
            # but not surnames that are ordinary words ("drivers" is not Paddy Driver).
            for t in q:
                if t in COMMON_WORD_SURNAMES or t in F1_WORDS or t in self.STANDING_WORDS:
                    continue
                if t in self.surnames and self.surnames[t] not in keep:
                    keep.append(self.surnames[t])
        return keep[:3]

    STANDING_WORDS = {stem(w) for w in """point points position positions standing standings finish finished
        place placed rank ranked table second third fourth fifth sixth leader leading lead""".split()}
    TEAM_WORDS = {"team", "constructor", "constructors"}

    def standing_targets(self, query, entities):
        """Exact standings passages for 'points/position/standings' questions that name a
        year -> (passage indexes, notes). A note is a made-up passage saying the driver/team
        has no result that season, so the model can't borrow another year's numbers."""
        toks = set(tokenize(query))
        years = re.findall(r"\b(19[5-9]\d|20[0-2]\d)\b", query)
        if not years or not (toks & self.STANDING_WORDS):
            return [], []
        y = years[0]
        ids, notes = [], []
        for i in entities:
            kind, slug = self.passages[i]["id"].split(":", 1)
            skind = "standing" if kind == "driver" else "cstanding"
            pid = f"{skind}:{y}-{slug}"
            if pid in self.by_id:
                ids.append(self.by_id[pid])
                continue
            p = self.passages[i]
            name, raced = p["name"], p.get("seasons", {})
            title = "Drivers' Championship" if kind == "driver" else "Constructors' Championship"
            if y in raced:
                team = f" ({raced[y]})" if kind == "driver" else ""
                text = (f"{name} has no {y} {title} position: {name} raced in the {y} Formula 1 season{team} "
                        f"but scored no championship points, so has 0 points and no championship position in {y}.")
            else:
                seasons = year_spans({int(s) for s in raced})
                text = (f"{name} has no {y} {title} result: {name} did not take part in the {y} Formula 1 "
                        f"season, so there are no {y} points or position for {name}."
                        + (f" {name} raced in: {seasons}." if seasons else ""))
            notes.append({"id": f"note:no-{skind}-{y}-{slug}", "kind": "note", "score": 1.0, "text": text})
        if not entities:
            table = f"{'cstandings' if toks & self.TEAM_WORDS else 'standings'}:{y}"
            if table in self.by_id:
                ids.append(self.by_id[table])
        return ids, notes

    @property
    def embedder(self):
        """Loaded on first use, so the web app can serve data pages without torch installed."""
        if self._embedder is None:
            from sentence_transformers import SentenceTransformer
            self._embedder = SentenceTransformer(self._embed_model, device="cpu")
        return self._embedder

    def search(self, query, k=5, rrf_k=60, pool=100):
        sparse = self.bm25.scores(query)
        try:
            dense = self.emb @ self.embedder.encode(BGE_QUERY_PREFIX + query, normalize_embeddings=True)
            score_sets = (dense, sparse)
        except ImportError:
            # sentence-transformers/torch isn't installed (e.g. the Vercel deployment) -
            # fall back to keyword search plus the entity/standings boosting below.
            score_sets = (sparse,)
        fused = {}
        for scores in score_sets:
            for rank, i in enumerate(np.argsort(-scores)[:pool]):
                fused[i] = fused.get(i, 0.0) + 1.0 / (rrf_k + rank + 1)
        # A question naming a driver/team in full is usually about that entity's
        # career, unless it names a year (then it's about a race/season) - so the
        # entity passage goes first without a year, and stays in the top-k with one.
        best = max(fused.values(), default=0.0)
        has_year = re.search(r"\b(19[5-9]\d|20\d\d)\b", query) is not None
        entities = self.mentioned_entities(query)
        for i in entities:
            fused[i] = max(fused.get(i, 0.0), best * (0.5 if has_year else 1.0) + 1e-3)
        # "How many points does Hamilton have in 2026?" -> his 2026 standing, first.
        targets, notes = self.standing_targets(query, entities)
        for i in targets:
            fused[i] = best + 2e-3
        top = sorted(fused, key=fused.get, reverse=True)[:k - len(notes)]
        return notes + [dict(self.passages[i], score=round(fused[i], 4)) for i in top]


# ---------------------------------------------------------------- routing

SMALL_TALK = re.compile(
    r"^\s*(h+i+|hello+|hey+|hiya|yo|sup|howdy|good (morning|afternoon|evening|night)|how are you( doing)?|"
    r"thanks?( you)?( so much)?|thx|ty|cheers|bye|goodbye|see you|ok(ay)?|cool|nice|great|awesome|"
    r"yes|yeah|yep|yup|no|nope|nah|sure|alright|right|got it|i see|sounds good|perfect|correct|wow|lol|"
    r"who are you|what are you|what can you do|what do you know|help)\b[\s!.?,]*(there|mate|bot)?[\s!.?]*$",
    re.I)
F1_WORDS = {stem(w) for w in """f1 formula grand prix gp race raced racing win won winner victory pole podium
    champion championship title driver team constructor season circuit track lap fastest born birthday birth
    nationality age old point start entry debut length long km turn corner lineup line teammate drive drove
    driving retire retired record qualifying qualified grid car engine standings career
    slipstream draft tow downforce drag drs ers mgu mgu-k mgu-h aero aerodynamic wing wings floor diffuser halo
    turbo turbocharger chassis battery energy harvest deploy brake brakes tyre tyres tire tires compound slick
    slicks intermediate wets undercut overcut apex chicane kerb curb marshal flag flags yellow red blue chequered
    chequered-flag parc ferme penalty penalties sector sectors gap interval pit pitlane box chequered stewards
    fia overtake overtaking dirty clean grip traction telemetry sprint practice fp1 fp2 fp3 safety vsc dnf
    graining blistering formation sidepod nose cockpit wheelbase ballast steward
    apex chicane hairpin kerb curb camber understeer oversteer principal power runoff
    weekend gearbox gear helmet marble marbles barrier barriers boost superclip superclipping
    fuel refuel refuelling cost cap budget colour colours color colors result results protest appeal
    scrutineer scrutineering unsafe release aduo adou super licence superlicence hans halo
    plank skid porpoise porpoising telemetry simulator cfd wind tunnel madring portimao istanbul
    photage grade homologation licence track limit limits limitation suit glove gloves visor
    paddle paddles steering wheel g-force gforce fitness hydration drink equalisation equalization
    manufacturer manufacturers audi honda cadillac mercedes ferrari""".split()}
CHAT_SYSTEM = (
    "You are a friendly Formula 1 statistics assistant. Reply in one or two short sentences. "
    "You can answer questions about F1 drivers, teams, races, circuits and seasons from 1950 to 2026."
)
OFF_TOPIC_REPLY = ("I can only answer Formula 1 questions - drivers, teams, races, circuits and seasons "
                   "from 1950 to 2026.")


def route(question, retriever):
    """'chat' (greeting/thanks), 'f1' (worth searching the F1 data), or 'offtopic'."""
    if SMALL_TALK.match(question):
        return "chat"
    toks = set(tokenize(question))
    if (re.search(r"\b(19[5-9]\d|20[0-2]\d)\b", question) or toks & F1_WORDS
            or toks & retriever.place_words or retriever.mentioned_entities(question)):
        return "f1"
    return "offtopic"


def chat_reply(model, tokenizer, message):
    """Small talk from the base model (adapter off: the fine-tuned one only states facts)."""
    msgs = [{"role": "system", "content": CHAT_SYSTEM}, {"role": "user", "content": message}]
    disable = getattr(model, "disable_adapter", None)
    if disable is not None:
        with disable():
            return answer(model, tokenizer, msgs, max_new_tokens=60)
    return answer(model, tokenizer, msgs, max_new_tokens=60)


def note_answer(hits):
    """If retrieval found that the driver/team didn't take part in the season asked
    about, answer that directly - the model tends to invent a number instead."""
    notes = [h for h in hits if h.get("kind") == "note"]
    if not notes:
        return None
    # The note text is already a complete, true answer; drop its lead-in label.
    return " ".join(h["text"].split(": ", 1)[1] for h in notes) or None


# ---------------------------------------------------------------- comparison / profile tables

COMPARE_WORDS = re.compile(r"\b(compare|comparison|compared|vs\.?|versus|better|best|more|most|fewer|less|against|"
                           r"between|difference|differ|head[- ]to[- ]head|h2h|stats|statistics|record|records|"
                           r"who has|who had)\b", re.I)
PROFILE_WORDS = re.compile(r"\b(stats|statistics|profile|tell me about|who is|who was|summary|summari[sz]e|overview|"
                           r"career record|record of|everything about)\b", re.I)


def norm_text(t):
    return unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()


def _fmt(v):
    return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)


def stats_answer(question, retriever):
    """Comparison or profile answer built directly from the stored numbers - a 1.5B
    model mixes up labels when it has to merge several stat-heavy passages."""
    if re.search(r"\b(19[5-9]\d|20[0-2]\d)\b", question):
        return None                      # season-specific: standings handle that
    ents = [retriever.passages[i] for i in retriever.mentioned_entities(question)]
    ents = [e for e in ents if e.get("stats")]
    if not ents:
        return None
    ents = [e for e in ents if e["kind"] == ents[0]["kind"]]
    # Keep the order the question names them in ("Ferrari vs McLaren").
    ql = norm_text(question)
    def pos(e):
        hits = [ql.find(p) for p in [norm_text(e["name"])] + norm_text(e["name"]).split() if ql.find(p) >= 0]
        return min(hits) if hits else len(ql)
    ents.sort(key=pos)
    if len(ents) >= 2 and (COMPARE_WORDS.search(question) or re.search(r"\band\b|&|,", question)):
        pass
    elif len(ents) == 1 and PROFILE_WORDS.search(question):
        pass
    else:
        return None

    when = f" (F1DB data through {retriever.data_through})" if retriever.data_through else ""
    names = [e["name"] for e in ents]
    rows = list(ents[0]["stats"])

    def info(e):
        d = dict(e.get("info", {}))
        for k in ("Current team", "Last team"):          # one row for both
            if k in d:
                d["Team (latest)"] = d.pop(k)
        return d
    infos = [info(e) for e in ents]
    info_rows = list(dict.fromkeys(k for d in infos for k in d))
    table = [[""] + names]
    table += [[r] + [_fmt(e["stats"][r]) for e in ents] for r in rows]
    table += [[r] + [str(d.get(r, "-")) for d in infos] for r in info_rows]
    widths = [max(len(row[c]) for row in table) + 2 for c in range(len(table[0]))]
    title = " vs ".join(names) if len(ents) > 1 else names[0]
    lines = [f"{title} - career totals{when}:"]
    lines += ["  " + "".join(cell.ljust(widths[c]) for c, cell in enumerate(row)).rstrip() for row in table]
    if len(ents) > 1:
        leads = {n: [] for n in names}
        for r in rows:
            vals = [e["stats"][r] for e in ents]
            top = max(vals)
            if vals.count(top) == 1:
                leads[names[vals.index(top)]].append(f"{r.lower()} ({' vs '.join(_fmt(v) for v in vals)})")
        summary = [f"{n} leads on {', '.join(l)}." for n, l in leads.items() if l]
        lines.append(" ".join(summary) if summary else "They are level on every count.")
    return "\n".join(lines)


def build_messages(question, hits):
    facts = "\n".join(f"[{n}] {h['text']}" for n, h in enumerate(hits, 1))
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"Facts:\n{facts}\n\nQuestion: {question}"},
    ]


def answer(model, tokenizer, messages, max_new_tokens=120):
    import torch

    prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False)
    return tokenizer.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True).strip()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--index", default="rag_index")
    p.add_argument("--adapter", default=None, help="LoRA adapter folder; omit to use the base model")
    p.add_argument("--base-model", default=None, help="Default: the adapter's base, else Qwen/Qwen2.5-1.5B-Instruct")
    p.add_argument("--quantization", choices=["none", "8-bit", "4-bit"], default="4-bit")
    p.add_argument("--top-k", type=int, default=5, help="Passages put into the prompt")
    p.add_argument("--question", default=None, help="Ask one question and exit; omit for interactive mode")
    p.add_argument("--show-sources", action="store_true", help="Print the retrieved passages")
    p.add_argument("--retrieve-only", action="store_true", help="Only search, don't load the LLM")
    a = p.parse_args()

    print("Loading retriever...")
    retriever = Retriever(a.index)

    model = tokenizer = None
    if not a.retrieve_only:
        from chat import load

        base = a.base_model
        if a.adapter and not base:
            with open(os.path.join(a.adapter, "adapter_config.json")) as f:
                base = json.load(f)["base_model_name_or_path"]
        base = base or "Qwen/Qwen2.5-1.5B-Instruct"
        print(f"Loading {base}" + (f" + adapter {a.adapter}" if a.adapter else " (no adapter)") + "...")
        model, tokenizer = load(base, a.adapter, a.quantization)

    history = []   # (standalone question, answer) of recent F1 turns

    def handle(q):
        kind = route(q, retriever)
        if kind == "chat":          # greetings/thanks/yes: no search, not remembered
            print("Answer:", chat_reply(model, tokenizer, q) if model is not None else "(small talk - no search)")
            return
        # Follow-ups ("and what about George Russell?", "in 2026") -> full question
        full_q = q
        if model is not None and history:
            from verify_chat import standalone_question
            full_q, how = standalone_question(model, tokenizer, retriever, q, history)
            if how:
                print(f"  Understood as: {full_q}")
        if kind == "offtopic" and route(full_q, retriever) == "offtopic":
            print("Answer:", OFF_TOPIC_REPLY)
            return
        table = stats_answer(full_q, retriever)
        if table and not a.retrieve_only:
            print("Answer:", table)
            history.append((full_q, table.splitlines()[0]))
            return
        hits = retriever.search(full_q, k=a.top_k)
        if a.show_sources or a.retrieve_only:
            for n, h in enumerate(hits, 1):
                print(f"  [{n}] ({h['id']}, {h['score']}) {h['text']}")
        if not a.retrieve_only:
            reply = note_answer(hits) or answer(model, tokenizer, build_messages(full_q, hits))
            print("Answer:", reply)
            history.append((full_q, reply))
            del history[:-6]

    if a.question:
        handle(a.question)
        return
    print("Interactive RAG chat with memory. Type a question, 'reset' to forget the conversation, or 'quit'.")
    while True:
        q = input("\nYou: ").strip()
        if q.lower() in ("quit", "exit"):
            break
        if q.lower() == "reset":
            history.clear()
            print("  (conversation forgotten)")
            continue
        if q:
            handle(q)


if __name__ == "__main__":
    main()
