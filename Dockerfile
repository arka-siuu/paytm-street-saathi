# Street Saathi: one image serving the API and the built web app.
# Build:  docker build -t street-saathi .
# Run:    docker run --env-file .env -p 8000:8000 -v saathi-data:/app/data street-saathi

FROM public.ecr.aws/docker/library/node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM public.ecr.aws/docker/library/python:3.14-slim
# ffmpeg converts browser audio (webm/ogg) to wav for models that need it.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ backend/
COPY scripts/ scripts/
# Eval and load-test results shown on the Observability tab (the data/ volume would hide data/evals)
COPY data/evals/*.json evals_snapshot/
# The 60-second explainer shown in Judge View (served by /api/media/explainer.mp4)
COPY docs/Paytm_Street_Saathi_Video/Paytm_Street_Saathi_60s.mp4 docs/Paytm_Street_Saathi_Video/
COPY --from=web /web/dist frontend/dist
COPY deploy/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && useradd -m saathi && mkdir -p /app/data && chown -R saathi /app
USER saathi
ENV DATABASE_PATH=/app/data/street_saathi.db PYTHONUNBUFFERED=1
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fs localhost:8000/api/health || exit 1
ENTRYPOINT ["/entrypoint.sh"]
