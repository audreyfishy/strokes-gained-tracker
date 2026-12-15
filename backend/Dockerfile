# syntax=docker/dockerfile:1.7
### Multi-stage optimized Dockerfile for backend (サイズ削減版)
FROM python:3.11-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /wheels
COPY requirements-prod.txt ./

# 最小限のビルドツールのみインストール
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    build-essential \
    gcc \
    libpq-dev \
    && pip wheel --wheel-dir=/wheels -r requirements-prod.txt \
    && apt-get purge -y --auto-remove build-essential gcc \
    && rm -rf /var/lib/apt/lists/* /root/.cache

# 最終イメージ（最小構成）
FROM python:3.11-slim

# 非rootユーザー作成
RUN adduser --disabled-password --gecos "" --uid 1000 appuser 2>/dev/null || true

WORKDIR /app

# wheelから依存関係をインストール
COPY --from=builder /wheels /wheels
COPY requirements-prod.txt ./
RUN pip install --no-cache-dir --no-index --find-links=/wheels -r requirements-prod.txt \
    && rm -rf /wheels /root/.cache /tmp/*

# アプリケーションコードをコピー（.dockerignoreで不要ファイルを除外）
COPY --chown=appuser:appuser . .

EXPOSE 8080

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

USER appuser

# ヘルスチェック追加（オプション）
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8080/health')" || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
