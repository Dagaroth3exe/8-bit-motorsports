"""Vercel entrypoint: 8-bit F1 World as a FastAPI app (no local model; Ask answers
via the Groq API when GROQ_API_KEY is set, retrieval-augmented from rag_index/).

Vercel runs this as a Python function and serves `app`. Locally you can try it with:
    VERCEL=1 .venv/bin/python -m uvicorn app:app --port 8000
"""
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "webui"))

from rag import Retriever          # noqa: E402  (numpy only; the embedder loads lazily and isn't used)
from server import create_app      # noqa: E402  (webui/server.py)

app = create_app(Retriever(os.path.join(ROOT, "rag_index")), None, None, ask_enabled=True)
