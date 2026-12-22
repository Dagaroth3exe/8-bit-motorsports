# 8-bit F1 World: the web app without the model (Ask is off), for public hosting.
# Build:  docker build -t f1world .
# Run:    docker run -p 7860:7860 f1world        then open http://localhost:7860
FROM python:3.12-slim

RUN useradd -m -u 1000 app
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=app:app rag.py ./
COPY --chown=app:app rag_index/ rag_index/
COPY --chown=app:app f1db_raw/extracted/ f1db_raw/extracted/
COPY --chown=app:app f1_raw/extracted/ f1_raw/extracted/
COPY --chown=app:app webui/server.py webui/schedule.py webui/highlights.py webui/news.py webui/groq_client.py webui/
COPY --chown=app:app webui/cache/ webui/cache/
COPY --chown=app:app webui/static/ webui/static/

USER app
ENV PYTHONUNBUFFERED=1 PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "python webui/server.py --no-model --no-ask --host 0.0.0.0 --port ${PORT}"]
