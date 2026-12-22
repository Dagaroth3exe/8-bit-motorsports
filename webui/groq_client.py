"""Groq chat completions (OpenAI-compatible), used to answer RAG questions on
deployments without a local GPU/model (e.g. Vercel). stdlib only - no SDK needed.
"""
import json
import os
import re
import urllib.error
import urllib.request

API_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")
TIMEOUT = 20
# Groq's API sits behind Cloudflare, which 403s (error 1010) requests with no/unusual
# User-Agent, such as urllib's default - a real one gets through.
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36"

SYSTEM_PROMPT = (
    "You are the F1 facts assistant for 8-bit Motorsports, covering Formula 1 history from "
    "1950 through the 2026 season. Answer the question using ONLY the numbered facts below - "
    "do not use outside knowledge. Be short and precise (1-3 sentences), in plain prose. "
    "Never include citation markers, footnotes, bracketed references (like [1] or \u3010...\u3011) "
    "or source numbers in your reply - just state the answer. If the facts do not contain the "
    "answer, say you don't know rather than guessing."
)
# Some models append bracketed citation-style tokens (e.g. "\u30101\u2020L1-L3\u3011") despite the
# system prompt - strip anything matching that shape as a safety net.
_CITATION_RE = re.compile(r"[\u3010\[]\s*\d+[^\]\u3011]*[\u3011\]]")


class GroqError(Exception):
    pass


def available():
    return bool(os.environ.get("GROQ_API_KEY"))


def _facts_block(hits):
    return "\n".join(f"{i + 1}. {h['text']}" for i, h in enumerate(hits))


def complete(messages, api_key=None, temperature=0.2, max_tokens=300):
    """messages: [{"role": "system"|"user"|"assistant", "content": "..."}]. Raises GroqError."""
    api_key = api_key or os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise GroqError("GROQ_API_KEY is not set")
    payload = json.dumps({"model": MODEL, "messages": messages, "temperature": temperature,
                          "max_tokens": max_tokens}).encode()
    req = urllib.request.Request(API_URL, data=payload, method="POST",
                                  headers={"Authorization": f"Bearer {api_key}",
                                           "Content-Type": "application/json",
                                           "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        raise GroqError(f"Groq request failed: {e.code} {e.read().decode(errors='replace')[:200]}")
    except Exception as e:
        raise GroqError(f"Groq request failed: {type(e).__name__}: {e}")
    try:
        text = data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError) as e:
        raise GroqError(f"Unexpected Groq response: {e}")
    text = _CITATION_RE.sub("", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def answer(question, hits, api_key=None):
    """Answer `question` grounded in retrieved passages `hits` (from Retriever.search)."""
    system = SYSTEM_PROMPT + "\n\nFacts:\n" + _facts_block(hits)
    return complete([{"role": "system", "content": system}, {"role": "user", "content": question}],
                    api_key=api_key)


def chat(message, api_key=None):
    """Small talk / greetings, no F1 facts needed."""
    system = ("You are a friendly Formula 1 assistant for 8-bit Motorsports. Reply in one short "
              "sentence. You can answer questions about F1 drivers, teams, races, circuits and "
              "seasons from 1950 to 2026.")
    return complete([{"role": "system", "content": system}, {"role": "user", "content": message}],
                    api_key=api_key, max_tokens=60)
