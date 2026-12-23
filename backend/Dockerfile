# Vocalis TTS backend — free neural text-to-speech API (Kokoro-82M, CPU)
# Works on Hugging Face Spaces (Docker), Render, Fly.io, any VPS, or locally.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=7860 \
    MODEL_DIR=/app/models \
    MODEL_FILE=kokoro-v1.0.int8.onnx \
    VOICES_FILE=voices-v1.0.bin

WORKDIR /app

# libgomp1 is required by onnxruntime; curl is used for model download + healthcheck.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Bake the model into the image so cold starts do not re-download it.
# (kokoro-v1.0.int8.onnx ~109 MB, voices-v1.0.bin ~27 MB)
RUN mkdir -p /app/models \
    && curl -L --fail --silent --show-error -o /app/models/kokoro-v1.0.int8.onnx \
       https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.int8.onnx \
    && curl -L --fail --silent --show-error -o /app/models/voices-v1.0.bin \
       https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin

COPY app.py ./

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD curl -fsS "http://localhost:${PORT}/health" > /dev/null || exit 1

CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT} --workers 1"]
