"""Recall-then-verify chat: the fine-tuned model answers from what it learned,
then RAG checks that answer against the F1 data before it is shown.

For each question:
  1. RECALL   - the model answers from memory only (no retrieved facts).
  2. RETRIEVE - search rag_index/ with the question plus the draft answer.
  3. GROUNDED ANSWER - the model answers again, this time reading the facts;
                its claims must appear in those facts (checked in code).
  4. VERIFY   - compare the claims (names, numbers, dates, teams) of the two
                answers in code:
                  - the memory answer shares its key claim with the grounded
                    answer, and any extra details are in the top passage
                      -> VERIFIED, keep the memory answer
                  - they disagree -> CORRECTED, give the grounded answer
                  - memory answer has nothing to check -> grounded answer
                  - grounded answer not backed by the facts -> UNCERTAIN
                (Checking words against the facts alone isn't enough: "Michael
                Schumacher" is in the 1994 San Marino passage as the winner, not
                the pole sitter. The grounded answer knows which field was asked.)

Conversation memory: follow-ups ("How many poles does he have?", "What about
2009?") are first rewritten into a standalone question from the recent turns,
by the base model (adapter switched off - it follows instructions better), with
a rule-based fallback. Type 'reset' to forget the conversation.

Usage:
    .venv/bin/python verify_chat.py --adapter outputs/f1_small_v1
    .venv/bin/python verify_chat.py --adapter outputs/f1_small_v1 --question "Who won the 2008 Monaco Grand Prix?"
    .venv/bin/python verify_chat.py --adapter outputs/f1_small_v1 --show-sources
"""
import argparse
import json
import os
import re
import unicodedata

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from rag import OFF_TOPIC_REPLY, Retriever, answer, build_messages, chat_reply, note_answer, route, stats_answer

# Capitalised words that start sentences or are generic, not claims.
NOT_CLAIMS = {
    "the", "a", "an", "he", "she", "they", "it", "his", "her", "their", "yes", "no", "in", "on", "at",
    "formula", "grand", "prix", "championship", "championships", "drivers", "driver", "constructors",
    "constructor", "team", "teams", "world", "season", "race", "races", "career", "circuit", "i",
}


def norm(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"(?<=\d),(?=\d{3})", "", text)  # 1,088,648 -> 1088648


def extract_claims(draft, question):
    """Names and numbers in the draft that the question didn't already contain."""
    q = norm(question)
    claims = []
    for n in re.findall(r"\d+(?:[.,]\d+)*", draft):
        n = norm(n)
        if not re.search(rf"(?<![\d.]){re.escape(n)}(?![\d.])", q):
            claims.append(n)
    # Runs of Capitalised words ("Jenson Button", "Red Bull", "March")
    for run in re.findall(r"[A-ZÀ-Ý][\w'’.-]*(?:\s+(?:de|da|von|van|der|di)?\s*[A-ZÀ-Ý][\w'’.-]*)*", draft):
        words = [w for w in run.split() if norm(w).strip(".'’") not in NOT_CLAIMS]
        if not words:
            continue
        phrase = norm(" ".join(words)).strip(".'’")
        if phrase and phrase not in q:
            claims.append(phrase)
    return list(dict.fromkeys(claims))


def check_claims(claims, hits):
    """claim -> index (1-based) of the first passage containing it, or None."""
    texts = [norm(h["text"]) for h in hits]
    found = {}
    for c in claims:
        pat = (rf"(?<![\d.]){re.escape(c)}(?![\d])" if re.fullmatch(r"[\d.]+", c)
               else rf"\b{re.escape(c)}\b")
        found[c] = next((i + 1 for i, t in enumerate(texts) if re.search(pat, t)), None)
    return found


# ---------------------------------------------------------------- conversation memory

FOLLOW_UP_WORDS = {"he", "him", "his", "she", "her", "hers", "they", "them", "their", "it", "its",
                   "that", "this", "those", "these", "there", "same", "then"}
FOLLOW_UP_STARTS = ("what about", "how about", "and ", "what of", "same for", "also ")
REWRITE_SYSTEM = (
    "Rewrite the user's latest question so it can be understood without the conversation. "
    "Replace pronouns (he, his, they, it, that race, that team) with the names they refer to, and fill in "
    "whatever a short follow-up like 'what about 2009?' leaves out from the previous question. "
    "Keep the question's meaning. If it is already clear on its own, return it unchanged. "
    "Output only the rewritten question."
)
REWRITE_EXAMPLES = [
    ("User: Who won the 2008 Formula 1 Drivers' Championship?\nAssistant: Lewis Hamilton won the 2008 Drivers' Championship.",
     "How many poles does he have?", "How many pole positions does Lewis Hamilton have?"),
    ("User: Who won the 2021 Abu Dhabi Grand Prix?\nAssistant: Max Verstappen (Red Bull) won the 2021 Abu Dhabi Grand Prix.",
     "What about 2022?", "Who won the 2022 Abu Dhabi Grand Prix?"),
    ("User: How many Constructors' Championships has McLaren won?\nAssistant: McLaren has won 10 Constructors' Championships.",
     "And Ferrari?", "How many Constructors' Championships has Ferrari won?"),
    ("User: When was Ayrton Senna born?\nAssistant: Ayrton Senna was born on 21 March 1960.",
     "Who won the 1994 San Marino Grand Prix?", "Who won the 1994 San Marino Grand Prix?"),
]


def names_something(question, retriever):
    """Does the question name a year, a driver/team, or a Grand Prix / circuit?"""
    return bool(re.search(r"\b(19|20)\d\d\b", question) or retriever.mentioned_entities(question)
                or re.search(r"grand prix|circuit|\bgp\b", question, re.I))


def needs_rewrite(question, history, retriever=None):
    if not history:
        return False
    q = question.lower().strip()
    words = re.findall(r"[a-z']+", q)
    return (any(w in FOLLOW_UP_WORDS for w in words) or q.startswith(FOLLOW_UP_STARTS)
            or len(words) <= 3
            # "Who was on pole?" names nothing, so it must lean on the conversation
            or (retriever is not None and not names_something(question, retriever)))


def format_history(history, turns=3):
    return "\n".join(f"User: {q}\nAssistant: {a}" for q, a in history[-turns:])


def last_entity(retriever, history):
    """Most recent driver/team name mentioned in the conversation."""
    for q, a in reversed(history):
        for text in (a, q):
            ids = retriever.mentioned_entities(text)
            if ids:
                return retriever.passages[ids[0]]["name"]
    return None


RACE_TITLE = re.compile(r"\b(?:19|20)\d\d [A-Z][\w'’ -]*?Grand Prix")
STOP = {"who", "what", "when", "where", "which", "how", "many", "much", "is", "was", "were", "are", "did", "does",
        "do", "the", "a", "an", "of", "for", "in", "on", "at", "to", "and", "about", "have", "has", "had", "be",
        "won", "win"} | FOLLOW_UP_WORDS


def content_words(text):
    from rag import tokenize
    return {t for t in tokenize(text) if t not in STOP and not t.isdigit()}


def last_match(history, pattern):
    for q, a in reversed(history):
        for text in (q, a):
            m = pattern.findall(text)
            if m:
                return m[-1]
    return None


def swap_entity(prev_q, new_name, retriever):
    """Put new_name where the previous question named its driver/team - written in
    full, or as just a first or last name ("Lewis")."""
    ents = retriever.mentioned_entities(prev_q)
    if not ents or not retriever.mentioned_entities(new_name):
        return None
    full = retriever.passages[ents[0]]["name"]
    for written in [full] + full.split()[::-1]:
        m = re.search(rf"\b{re.escape(written)}\b", prev_q, re.I)
        if m:
            return prev_q[:m.start()] + new_name + prev_q[m.end():]
    return None


YEAR_ONLY = re.compile(r"(19|20)\d\d")


def bare_tail(q):
    """'and what about George Russell?' -> 'George Russell'; 'in 2026' -> '2026'."""
    t = q.strip().rstrip("?.! ")
    while True:
        new = re.sub(r"^(what about|how about|and|so|but|what of|same for|also|then|ok|okay|now|in|for|at|"
                     r"with|the|during|of)\s+", "", t, flags=re.I).strip(" ,")
        if new == t:
            return t
        t = new


def rule_rewrite(question, history, retriever):
    """Exact substitutions for common follow-ups; also the fallback when the model's rewrite looks wrong."""
    prev_q = history[-1][0]
    q = question.strip()
    # "that race", "that grand prix" -> last race named in the conversation
    race = last_match(history, RACE_TITLE)
    if race:
        q = re.sub(r"\b(that|this|the same) (race|grand prix|gp)\b", f"the {race}", q, flags=re.I)
    year = last_match(history, re.compile(r"\b(?:19|20)\d\d\b"))
    if year:
        q = re.sub(r"\b(that|this|the same) (year|season)\b", year, q, flags=re.I)
    team = None
    for qq, aa in reversed(history):
        ids = [i for i in retriever.mentioned_entities(f"{qq} {aa}") if retriever.passages[i]["kind"] == "constructor"]
        if ids:
            team = retriever.passages[ids[0]]["name"]; break
    if team:
        q = re.sub(r"\b(that|this|the same) team\b", team, q, flags=re.I)
    # Still names nothing ("Who was on pole?") -> attach the race from the previous question.
    prev_race = RACE_TITLE.findall(prev_q)
    if prev_race and not names_something(q, retriever):
        q = q.rstrip("?. ") + f" at the {prev_race[-1]}?"
    tail = bare_tail(q)
    if (q.lower().startswith(FOLLOW_UP_STARTS) or YEAR_ONLY.fullmatch(tail)) and tail:
        if re.fullmatch(r"(19|20)\d\d", tail):                     # "what about 2009?" / "and in 2008?"
            if re.search(r"\b(19|20)\d\d\b", prev_q):
                return re.sub(r"\b(19|20)\d\d\b", tail, prev_q, count=1)
            return prev_q.rstrip("?. ") + f" in {tail}?"
        # "and Ferrari?" / "what about Russell?" / "what about Leclerc in 2025?"
        year = re.search(r"\b(19|20)\d\d\b", tail)
        name_part = re.sub(r"\s*\b(in|for|during)?\s*(19|20)\d\d\b", "", tail).strip(" ,") if year else tail
        swapped = swap_entity(prev_q, name_part, retriever) if name_part else None
        if swapped and year:
            swapped = (re.sub(r"\b(19|20)\d\d\b", year.group(0), swapped, count=1)
                       if re.search(r"\b(19|20)\d\d\b", swapped) else swapped.rstrip("?. ") + f" in {year.group(0)}?")
        if swapped:
            return swapped
    name = last_entity(retriever, history)
    if name:
        q = re.sub(r"\b(his|her)\b", f"{name}'s", q, flags=re.I)
        q = re.sub(r"\b(he|she|him|they|them)\b", name, q, flags=re.I)
    return q


def standalone_question(model, tokenizer, retriever, question, history):
    """(question to answer, how it was resolved)."""
    if not needs_rewrite(question, history, retriever):
        return question, None
    # "what about 2023?" / "and Ferrari?": an exact swap in the previous question beats the model.
    if question.lower().strip().startswith(FOLLOW_UP_STARTS) or YEAR_ONLY.fullmatch(bare_tail(question)):
        ruled = rule_rewrite(question, history, retriever)
        if ruled != question.strip():
            return ruled, "rules"
    msgs = [{"role": "system", "content": REWRITE_SYSTEM}]
    for conv, latest, rewritten in REWRITE_EXAMPLES:
        msgs.append({"role": "user", "content": f"Conversation:\n{conv}\n\nLatest question: {latest}"})
        msgs.append({"role": "assistant", "content": rewritten})
    msgs.append({"role": "user", "content": f"Conversation:\n{format_history(history)}\n\nLatest question: {question}"})
    disable = getattr(model, "disable_adapter", None)
    if disable is not None:
        with disable():
            out = answer(model, tokenizer, msgs, max_new_tokens=60)
    else:
        out = answer(model, tokenizer, msgs, max_new_tokens=60)
    out = out.strip().splitlines()[0].strip().strip('"') if out.strip() else ""
    words = set(re.findall(r"[a-z']+", out.lower()))
    # A good rewrite keeps every content word of the question ("pole" in "who was on
    # pole for that race?") and resolves the pronouns.
    looks_ok = (out and len(out) < 3 * len(question) + 80
                and not (words & {"he", "him", "his", "she", "her", "they", "them"})
                and content_words(question) <= content_words(out)
                and not re.search(r"\b(that|this) (race|team|year|season|grand prix)\b", out, re.I))
    if looks_ok:
        return out, "model"
    return rule_rewrite(question, history, retriever), "rules"


def recall(model, tokenizer, question):
    return answer(model, tokenizer, [{"role": "user", "content": question}], max_new_tokens=80)


def verify_and_answer(model, tokenizer, retriever, question, top_k=5):
    # Comparisons / profiles are built straight from the data: nothing to verify.
    table = stats_answer(question, retriever)
    if table:
        return {"question": question, "draft": None, "grounded": table, "status": "TABLE", "answer": table,
                "agrees": [], "disagree": [], "grounded_claims": {}, "evidence": [], "hits": []}
    # 1. what the model learned
    draft = recall(model, tokenizer, question)
    # 2. facts (searching with the draft too adds the record of whoever it names)
    hits = retriever.search(question, k=top_k)
    seen = {h["id"] for h in hits}
    extra = [h for h in retriever.search(f"{question} {draft}", k=top_k) if h["id"] not in seen][:2]
    evidence = hits + extra
    # 3. answer from the facts, and make sure that answer is itself backed by them
    #    ("didn't race that season" is stated directly - the model would invent a number)
    noted = note_answer(hits)
    if noted:
        d_claims = extract_claims(draft, question)
        return {"question": question, "draft": draft, "grounded": noted,
                "status": "CORRECTED" if d_claims else "FROM FACTS", "answer": noted,
                "agrees": [], "disagree": d_claims, "grounded_claims": {"no result that season": 1},
                "evidence": evidence, "hits": hits}
    grounded = answer(model, tokenizer, build_messages(question, hits))
    g_claims = extract_claims(grounded, question)
    g_found = check_claims(g_claims, hits)
    grounded_ok = bool(g_claims) and all(v is not None for v in g_found.values())
    # 4. compare
    d_claims = extract_claims(draft, question)
    g_set = set(g_claims)
    top = check_claims([c for c in d_claims if c not in g_set], hits[:1])
    agrees = [c for c in d_claims if c in g_set]
    extras_ok = all(v is not None for v in top.values())
    disagree = [c for c in d_claims if c not in g_set and top.get(c) is None]

    if not grounded_ok:
        status, final = "UNCERTAIN", grounded
    elif not d_claims:
        status, final = "FROM FACTS", grounded
    elif agrees and extras_ok:
        status, final = "VERIFIED", draft
    else:
        status, final = "CORRECTED", grounded
    return {"question": question, "draft": draft, "grounded": grounded, "status": status, "answer": final,
            "agrees": agrees, "disagree": disagree, "grounded_claims": g_found,
            "evidence": evidence, "hits": hits}


def show(result, show_sources=False):
    r = result
    if r["status"] == "TABLE":
        print("  Check:   ✓ built directly from the data (no model involved)")
        print(f"Answer: {r['answer']}")
        return
    print(f"  Memory:  {r['draft']}")
    src = ", ".join(f"'{c}' in [{i}]" for c, i in r["grounded_claims"].items() if i)
    if r["status"] == "VERIFIED":
        print(f"  Check:   ✓ verified against the data ({src})")
    elif r["status"] == "CORRECTED":
        wrong = ", ".join(repr(m) for m in r["disagree"]) or "answer"
        print(f"  Check:   ✗ memory was wrong ({wrong}); the data says otherwise ({src}) -> corrected")
    elif r["status"] == "FROM FACTS":
        print(f"  Check:   – memory gave nothing checkable -> answered from the data ({src})")
    else:
        print("  Check:   ? couldn't confirm this from the data - treat the answer as unverified")
    if show_sources:
        for n, h in enumerate(r["evidence"], 1):
            print(f"     [{n}] ({h['id']}) {h['text'][:200]}")
    print(f"Answer: {r['answer']}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--adapter", default="outputs/f1_small_v1", help="Fine-tuned LoRA adapter (what the model learned)")
    p.add_argument("--base-model", default=None)
    p.add_argument("--quantization", choices=["none", "8-bit", "4-bit"], default="4-bit")
    p.add_argument("--index", default="rag_index")
    p.add_argument("--question", default=None)
    p.add_argument("--show-sources", action="store_true")
    a = p.parse_args()

    from chat import load

    base = a.base_model
    if a.adapter and not base:
        with open(os.path.join(a.adapter, "adapter_config.json")) as f:
            base = json.load(f)["base_model_name_or_path"]
    base = base or "Qwen/Qwen2.5-1.5B-Instruct"

    print("Loading retriever...")
    retriever = Retriever(a.index)
    print(f"Loading {base}" + (f" + adapter {a.adapter}" if a.adapter else "") + "...")
    model, tokenizer = load(base, a.adapter, a.quantization)

    if a.question:
        kind = route(a.question, retriever)
        if kind == "chat":
            print("Answer:", chat_reply(model, tokenizer, a.question))
        elif kind == "offtopic":
            print("Answer:", OFF_TOPIC_REPLY)
        else:
            show(verify_and_answer(model, tokenizer, retriever, a.question), a.show_sources)
        return
    print("Recall-then-verify chat with memory. Type a question, 'reset' to forget the conversation, or 'quit'.")
    history = []
    while True:
        q = input("\nYou: ").strip()
        if q.lower() in ("quit", "exit"):
            break
        if q.lower() == "reset":
            history.clear()
            print("  (conversation forgotten)")
            continue
        if not q:
            continue
        if route(q, retriever) == "chat":          # greetings/thanks: no search, not remembered
            print("Answer:", chat_reply(model, tokenizer, q))
            continue
        full_q, how = standalone_question(model, tokenizer, retriever, q, history)
        if route(q, retriever) == "offtopic" and route(full_q, retriever) == "offtopic":
            print("Answer:", OFF_TOPIC_REPLY)
            continue
        if how:
            print(f"  Understood as: {full_q}")
        result = verify_and_answer(model, tokenizer, retriever, full_q)
        show(result, a.show_sources)
        history.append((full_q, result["answer"]))
        del history[:-6]


if __name__ == "__main__":
    main()
