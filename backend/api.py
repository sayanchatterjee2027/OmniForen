"""Local development API. Deploy only behind authentication and request limits."""
import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from threading import BoundedSemaphore

from fastapi import FastAPI, File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

ROOT = Path(__file__).resolve().parent
MAX_BYTES = 50 * 1024 * 1024
INFERENCE_TIMEOUT = 300
SLOTS = BoundedSemaphore(1)
TYPES = {
    "image": {".jpg", ".jpeg", ".png", ".webp"},
    "video": {".mp4", ".avi", ".mov", ".mkv", ".webm"},
    "audio": {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac"},
}
app = FastAPI(title="DeepSentry detection API")


@app.get("/health")
def health():
    required = ["models/model.h5", "models/temporal_lstm_model.h5", "aasist/models/weights/AASIST-L.pth"]
    return {"status": "ok", "checkpoints_present": all((ROOT / p).is_file() for p in required), "inference_verified": False}


def infer(kind, path, output_dir):
    try:
        result = subprocess.run(
            [sys.executable, str(ROOT / "multimodal/run_detection.py"), kind, str(path), "--output-dir", str(output_dir)],
            cwd=ROOT, capture_output=True, text=True, timeout=INFERENCE_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "Analysis timed out")
    if result.returncode:
        raise HTTPException(422, "Detection failed; check media and server configuration")
    try:
        data = json.loads(result.stdout)
    except ValueError:
        raise HTTPException(502, "Invalid detector response")
    gradcam = data.pop("gradcam", None)
    data["gradcam"] = None
    if gradcam:
        heatmap = Path(gradcam).resolve()
        if heatmap.parent == output_dir.resolve() and heatmap.is_file():
            data["gradcam"] = "data:image/jpeg;base64," + base64.b64encode(heatmap.read_bytes()).decode("ascii")
    return data


@app.post("/analyze/{kind}")
async def analyze(kind: str, file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if kind not in TYPES or suffix not in TYPES[kind]:
        await file.close()
        raise HTTPException(415, "Unsupported media type")
    if not SLOTS.acquire(blocking=False):
        await file.close()
        raise HTTPException(429, "Detector busy")
    try:
        with tempfile.TemporaryDirectory(prefix="deepsentry-api-") as directory:
            root = Path(directory)
            path = root / ("input" + suffix)
            total = 0
            with path.open("wb") as handle:
                while chunk := await file.read(1024 * 1024):
                    total += len(chunk)
                    if total > MAX_BYTES:
                        raise HTTPException(413, "Upload exceeds 50 MiB")
                    handle.write(chunk)
            if total == 0:
                raise HTTPException(400, "Empty upload")
            return await run_in_threadpool(infer, kind, path, root / "output")
    finally:
        SLOTS.release()
        await file.close()
