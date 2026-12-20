# Stage 1: Build the React + Vite frontend
FROM node:22-slim AS frontend
WORKDIR /build
COPY my-app/package.json my-app/package-lock.json ./
RUN npm ci
COPY my-app/index.html my-app/vite.config.ts my-app/tsconfig.json my-app/tsconfig.app.json my-app/tsconfig.node.json ./
COPY my-app/public ./public
COPY my-app/src ./src
RUN npm run build

# Stage 2: FastAPI + Tesseract OCR (Thai & English) + built frontend
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FRONTEND_DIST=/app/dist \
    UPLOAD_DIR=/app/uploads \
    COOKIE_SECURE=true \
    PORT=7860

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-tha \
    && rm -rf /var/lib/apt/lists/*

# Non-root UID 1000 is required by Hugging Face Spaces and good practice everywhere.
RUN useradd -m -u 1000 appuser
WORKDIR /app

COPY my-app/backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=appuser:appuser my-app/backend/app ./app
COPY --chown=appuser:appuser my-app/backend/alembic ./alembic
COPY --chown=appuser:appuser my-app/backend/alembic.ini ./alembic.ini
COPY --from=frontend --chown=appuser:appuser /build/dist ./dist
RUN mkdir -p /app/uploads && chown -R appuser:appuser /app

USER appuser
EXPOSE 7860

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --proxy-headers --forwarded-allow-ips='*'"]
