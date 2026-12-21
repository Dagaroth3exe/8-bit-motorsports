A small open-source project that fine-tunes a compact LLM (Qwen2.5-1.5B-Instruct) via LoRA/QLoRA on Formula 1 facts, combines it with a retrieval-augmented generation (RAG) pipeline for accurate Q&A, and ships the result inside 8-bit F1 World — a pixel-art-themed F1 companion site (live at 8bit-f1.vercel.app) with race schedules, driver/team stats, standings, a news carousel, and an "Ask" feature for natural-language F1 questions.

Pipeline, in order:

Data (build_f1_dataset.py, build_rag_index.py) — pulls the TracingInsights/F1DB CSV bundle (CC BY 4.0) and produces both a compact Q&A fine-tuning dataset (f1_small.jsonl) and a RAG knowledge base (rag_index/: embedded passages for semantic search).
Fine-tuning (train.py) — LoRA/QLoRA training runs on the Q&A dataset, saving adapters to outputs/; chat.py lets you sanity-check an adapter interactively.
Retrieval + answering (rag.py) — hybrid BM25 + embedding search over rag_index/, feeds the top facts to the model (base or fine-tuned) as grounded context; rag_retrieval_test.py / verify_chat.py / eval_odi.py cover evaluation.
Web app (webui/) — FastAPI backend (webui/server.py) serving a vanilla-JS/canvas frontend (webui/static/): race schedule & standings (Jolpica F1 API), YouTube highlights, live RSS news (Autosport/RaceFans), and the /api/ask endpoint wired to the RAG+model pipeline.
Deployment — app.py + vercel.json run the same FastAPI app on Vercel (static data + RAG retrieval only, no GPU model, Ask disabled there); Dockerfile supports a full self-hosted deployment with the model loaded. .github/workflows/update-data.yml refreshes race/standings/schedule data on a schedule.
In short: it's both an ML fine-tuning exercise (teaching a small model F1 trivia) and a complete small product built around it — the live site is the "storefront" for the fine-tuned model/RAG system underneath.
