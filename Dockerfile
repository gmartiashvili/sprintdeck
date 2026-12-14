FROM node:22-slim AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13.8 /uv /uvx /bin/

RUN useradd --create-home --shell /bin/sh appuser && \
    mkdir -p /app/data && chown -R appuser:appuser /app

WORKDIR /app/backend

COPY --chown=appuser:appuser backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev && chown -R appuser:appuser /app/backend

COPY --chown=appuser:appuser backend/app ./app
COPY --chown=appuser:appuser --from=frontend-builder /app/frontend/out ./static

ENV STATIC_DIR=/app/backend/static
ENV DB_PATH=/app/data/app.db

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["uv", "run", "--no-sync", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3).read()"]

CMD ["uv", "run", "--no-sync", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
