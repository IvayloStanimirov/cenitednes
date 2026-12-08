# Build from the repository root:  docker build -f services/ingestion/Dockerfile .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TZ=Europe/Sofia REPO_ROOT=/app RAW_DIR=/data/raw
WORKDIR /app

COPY services/ingestion/requirements.txt services/ingestion/requirements-dev.txt /app/services/ingestion/
RUN pip install --no-cache-dir -r /app/services/ingestion/requirements.txt -r /app/services/ingestion/requirements-dev.txt

COPY database /app/database
COPY services/ingestion /app/services/ingestion
COPY tests /app/tests

ENV PYTHONPATH=/app/services/ingestion
RUN useradd --create-home ingest && mkdir -p /data/raw && chown ingest /data/raw
USER ingest

ENTRYPOINT ["python", "-m", "cenitednes_ingest"]
