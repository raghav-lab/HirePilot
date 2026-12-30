FROM node:22-alpine AS frontend
WORKDIR /build
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
COPY web ./web
RUN npm ci && npm run build

FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HIREPILOT_BIND_HOST=0.0.0.0 \
    HIREPILOT_ALLOWED_HOST=127.0.0.1:9031 \
    HIREPILOT_PORT=9031 \
    HIREPILOT_AUTO_MIGRATE=1 \
    HIREPILOT_WORKER_ENABLED=1
WORKDIR /app
COPY requirements.txt requirements-persistence.txt ./
RUN python -m pip install --no-cache-dir --upgrade pip \
    && python -m pip install --no-cache-dir -r requirements.txt -r requirements-persistence.txt \
    && useradd --system --uid 10001 --create-home hirepilot
COPY server.py discovery.py worker.py auth.py ./
COPY storage ./storage
COPY --from=frontend /build/web ./web
USER 10001:10001
EXPOSE 9031
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9031/healthz', timeout=3).read()" || exit 1
CMD ["python", "server.py"]
