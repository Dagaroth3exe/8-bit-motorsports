# 8-bit Motorsports

A Formula 1 companion site with a pixel-art/streaming-app look, built around a small
fine-tuned LLM + retrieval-augmented generation (RAG) pipeline for natural-language
F1 Q&A — plus live race schedules, standings, driver/team stats, highlights and news.

Live site: **https://8bit-f1.vercel.app**

## What's in here

This repo covers the whole path from raw data to a deployed product:

1. **Data** — pulls the [TracingInsights F1 stats bundle](https://tracinginsights.com/stats/downloads/tracinginsights-f1-stats.zip)
   (F1DB, CC BY 4.0) and builds:
   - a compact Q&A fine-tuning dataset (`build_f1_dataset.py` → `f1_small.jsonl`)
   - a RAG knowledge base of embedded passages (`build_rag_index.py` → `rag_index/`)
2. **Fine-tuning** — LoRA/QLoRA training of `Qwen/Qwen2.5-1.5B-Instruct` on the Q&A
   dataset (`train.py` → adapters in `outputs/`), with `chat.py` for a quick interactive
   sanity check of a trained adapter.
3. **Retrieval + answering** — hybrid BM25 + embedding search over `rag_index/`,
   feeding the top facts to the model as grounded context (`rag.py`), with
   `rag_retrieval_test.py`, `verify_chat.py` and `eval_odi.py` for evaluation.
4. **Web app** (`webui/`) — a FastAPI backend serving a vanilla-JS/canvas frontend
   (`webui/static/`): race calendar & standings (Jolpica F1 API), track maps, YouTube
   highlights, a live news carousel (Autosport/RaceFans RSS), and `/api/ask` wired to
   the RAG + model pipeline.
5. **Deployment** — the same app runs two ways:
   - **Vercel** (`app.py` + `vercel.json`): static data + RAG retrieval only, no GPU
     model, `/api/ask` disabled.
   - **Docker** (`Dockerfile`): the public self-hosted build, same no-model/no-ask mode.
   - A full build with the fine-tuned model loaded needs a GPU and is run with
     `webui/server.py --adapter ...` directly.
6. **Keeping data fresh** — `.github/workflows/update-data.yml` refreshes race
   results, standings, track outlines, the calendar and highlight videos on a
   schedule (race Sundays + the following days) and commits the changes; Vercel
   redeploys automatically on every push to `main`.

## Quick start

### Web app only (no model, matches the public deployment)

```bash
pip install -r requirements-web.txt
python webui/server.py --no-model --no-ask --host 0.0.0.0 --port 7860
# open http://localhost:7860
```

### Web app with the fine-tuned model + Ask enabled

```bash
pip install -r requirements-web.txt
pip install torch transformers peft bitsandbytes   # model deps, not needed above
python webui/server.py --adapter outputs/f1_small_v1
# open http://127.0.0.1:8000
```

Useful server flags:

| Flag | Meaning |
|---|---|
| `--adapter PATH` | LoRA adapter to load (default `outputs/f1_small_v1`) |
| `--base-model NAME` | Base model (default `Qwen/Qwen2.5-1.5B-Instruct`) |
| `--quantization {none,8-bit,4-bit}` | Quantization for the base model (default `4-bit`) |
| `--no-model` | Skip loading the LLM entirely (UI testing) |
| `--no-ask` | Turn off `/api/ask` (what the public deployment uses) |
| `--host`, `--port` | Bind address (default `127.0.0.1:8000`) |

### Docker

```bash
docker build -t f1world .
docker run -p 7860:7860 f1world
# open http://localhost:7860
```

### Build the data + RAG index from scratch

```bash
.venv/bin/python build_f1_dataset.py --data-dir f1_raw/extracted --out f1_small.jsonl
.venv/bin/python build_rag_index.py --data-dir f1_raw/extracted --out rag_index
```

### Fine-tune and test an adapter

```bash
.venv/bin/python train.py --dataset f1_small.jsonl --run-name f1_v1
.venv/bin/python chat.py --adapter outputs/f1_v1 --question "Who won the 2008 Monaco Grand Prix?"
.venv/bin/python rag.py --adapter outputs/f1_v1 --question "Hamilton pole positions" --show-sources
```

## API (served by `webui/server.py` / `app.py`)

| Endpoint | Description |
|---|---|
| `GET /api/meta` | Data date, counts, whether the model is loaded |
| `GET /api/drivers` | Every driver: stats, info, seasons (year → team) |
| `GET /api/teams` | Every constructor: stats, info |
| `GET /api/news` | Latest F1 headlines (Autosport + RaceFans RSS), cached |
| `POST /api/ask` | `{"q": "...", "session": "...", "mode": "fast"\|"verify"}` — RAG + model Q&A |

## Environment variables

| Variable | Purpose |
|---|---|
| `F1W_CACHE_DIR` | Override the on-disk cache directory for schedule/news/highlights data |
| `VERCEL` | Set automatically on Vercel; switches the cache dir to `/tmp/f1w-cache` and disables the model |
| `OPENF1_API_KEY` | Optional: enables real-time live-session data via OpenF1 |

## Data & attribution

- Race/driver/constructor/circuit data compiled by [TracingInsights](https://tracinginsights.com)
  from [F1DB](https://github.com/f1db/f1db) (CC BY 4.0).
- Live schedule/standings via the [Jolpica F1 API](https://jolpi.ca/).
- Weather/forecast via [Open-Meteo](https://open-meteo.com/).
- News headlines link out to [Autosport](https://www.autosport.com/) and
  [RaceFans](https://www.racefans.net/) — only headline/excerpt/publisher thumbnail
  is shown, with a link to the original article; no article text is copied.
- Driver photos (where used) are sourced from Wikipedia/Wikimedia Commons with
  attribution, except where a specific photo credit is shown on the page.
