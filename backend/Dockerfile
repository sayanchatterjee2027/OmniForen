FROM python:3.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 KERAS_BACKEND=tensorflow \
    KERAS_HOME=/opt/keras TF_CPP_MIN_LOG_LEVEL=2 OMP_NUM_THREADS=2 \
    TF_NUM_INTRAOP_THREADS=2 TF_NUM_INTEROP_THREADS=2 DEEPSENTRY_REQUIRE_AUTH=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements-cpu.txt .
RUN python -m pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu \
    && python -m pip install --no-cache-dir -r requirements-cpu.txt && python -m pip check
# Fetch the real ImageNet weights at build time; a missing download fails the build.
RUN mkdir -p /opt/keras && python -c "from tensorflow.keras.applications import ResNet50; ResNet50(weights='imagenet', include_top=False, pooling='avg')" \
    && useradd --create-home --uid 10001 detector && chown -R detector:detector /opt/keras
# Fixed public scikit-image astronaut fixture for preview inference verification.
RUN python -m pip install --no-cache-dir scikit-image==0.25.2 \
    && mkdir -p /opt/diagnostics \
    && python -c "from skimage import data; import cv2; cv2.imwrite('/opt/diagnostics/face.jpg', cv2.resize(cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR), (320,320)), [cv2.IMWRITE_JPEG_QUALITY,60])" \
    && python -m pip uninstall -y scikit-image
COPY --chown=detector:detector . .
USER detector
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"
CMD ["sh", "-c", "exec python -m uvicorn api:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
