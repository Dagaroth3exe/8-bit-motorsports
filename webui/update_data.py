"""Refresh everything the app knows, e.g. after each race weekend.

  1. race data      TracingInsights F1 stats bundle (CC BY 4.0)  -> f1_raw/extracted/
  2. standings      F1DB season entrants + standings (CC BY 4.0)  -> f1db_raw/extracted/
  3. search index   rebuild rag_index/ so the chatbot knows the newest results
  4. track outlines bacinger/f1-circuits (MIT)                    -> webui/static/tracks/
  5. calendar       clear the cached Jolpica schedule so the next request is fresh
  6. highlights     official F1 race-highlight videos (channel RSS + verified backfill)

The running server keeps the old index in memory: restart it afterwards.

Usage:
    .venv/bin/python webui/update_data.py
Run it automatically, e.g. every 6 hours (crontab -e):
    0 */6 * * * cd /home/djt/repositories/FInetUne && .venv/bin/python webui/update_data.py >> webui/cache/update.log 2>&1
"""
import io
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY = sys.executable
UA = {"User-Agent": "8bitF1World/1.0 (local fan project)"}
TI_ZIP = "https://tracinginsights.com/stats/downloads/tracinginsights-f1-stats.zip"
F1DB_ZIP = "https://github.com/f1db/f1db/releases/latest/download/f1db-csv.zip"
F1DB_FILES = ["f1db-seasons-entrants-drivers.csv", "f1db-seasons-driver-standings.csv", "f1db-seasons-constructor-standings.csv",
              "f1db-races-race-results.csv"]    # race numbers per season


def download(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def step(name, fn):
    t = time.time()
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {name}...", flush=True)
    try:
        fn()
        print(f"    ok ({time.time() - t:.0f}s)")
        return True
    except Exception as e:
        print(f"    FAILED: {type(e).__name__}: {e}")
        return False


def race_data():
    data = download(TI_ZIP)
    dest = os.path.join(ROOT, "f1_raw", "extracted")
    with tempfile.TemporaryDirectory() as tmp:
        zipfile.ZipFile(io.BytesIO(data)).extractall(tmp)
        if not os.path.exists(os.path.join(tmp, "races.csv")):
            raise RuntimeError("unexpected bundle layout (no races.csv)")
        new = os.path.join(ROOT, "f1_raw", "extracted.new")
        shutil.rmtree(new, ignore_errors=True)
        shutil.copytree(tmp, new)
    shutil.rmtree(dest, ignore_errors=True)
    os.replace(new, dest)
    for line in open(os.path.join(dest, "DATA_DICTIONARY.md")):
        if "data through" in line:
            print("    " + line.strip())
            break


def standings():
    data = download(F1DB_ZIP)
    dest = os.path.join(ROOT, "f1db_raw", "extracted")
    os.makedirs(dest, exist_ok=True)
    z = zipfile.ZipFile(io.BytesIO(data))
    for name in F1DB_FILES:
        with z.open(name) as src, open(os.path.join(dest, name + ".new"), "wb") as out:
            out.write(src.read())
        os.replace(os.path.join(dest, name + ".new"), os.path.join(dest, name))


def run(*args):
    subprocess.run([PY, *args], cwd=ROOT, check=True)


def calendar():
    # re-fetch now; on failure the previous copy stays (deleting it first could leave none)
    sys.path.insert(0, os.path.join(ROOT, "webui"))
    from schedule import get_season
    print("    " + get_season(force=True)["source"])


def highlight_videos():
    sys.path.insert(0, os.path.join(ROOT, "webui"))
    import highlights
    from schedule import get_season
    print(f"    new from the channel feed: {highlights.refresh(force=True)}")
    season = get_season(force=True)
    missing = [r["name"] for r in highlights.for_season(season["races"], season["season"]) if not r["video"] and r.get("winner")]
    if missing:
        print(f"    searching for {len(missing)} missing: {highlights.backfill(season['season'], missing)} found")


def main():
    # --site-only: what the website needs, without torch (the Ask search embeddings are not rebuilt)
    site_only = "--site-only" in sys.argv
    index_args = ["build_rag_index.py", "--no-embed"] if site_only else ["build_rag_index.py"]
    results = [
        step("1/6 race data (TracingInsights)", race_data),
        step("2/6 standings (F1DB)", standings),
        step("3/6 search index" + (" (passages only)" if site_only else ""), lambda: run(*index_args)),
        step("4/6 track outlines", lambda: run("webui/build_tracks.py", "--refresh")),
        step("5/6 calendar cache", calendar),
        step("6/6 race highlights (YouTube)", highlight_videos),
    ]
    print("done." if all(results) else "done, with failures (see above).",
          "Restart webui/server.py to load the new data.")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
