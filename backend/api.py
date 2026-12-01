"""Local development API. Deploy only behind authentication and request limits."""
import base64
import json
import os
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from threading import BoundedSemaphore

from fastapi import FastAPI, File, HTTPException, UploadFile, Request
from starlette.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from multimodal.video_decode import decode_video, MAX_FALLBACK_BYTES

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

# Local development may omit the token; production container requires it.
@app.middleware("http")
async def guard_requests(request: Request, call_next):
    if request.url.path.startswith("/analyze") or request.url.path == "/internal/diagnostic-fixture":
        token = os.environ.get("DEEPSENTRY_API_KEY")
        if os.environ.get("DEEPSENTRY_REQUIRE_AUTH") == "1" and not token:
            return JSONResponse({"detail": "Server authentication not configured"}, status_code=503)
        if token and not secrets.compare_digest(
            request.headers.get("authorization", "").encode(), ("Bearer " + token).encode()
        ):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401)
        # Require a bounded Content-Length for inference endpoints; the reverse
        # proxy must also cap bodies, including chunked requests.
        if request.url.path == "/internal/diagnostic-fixture":
            return await call_next(request)
        raw = request.headers.get("content-length")
        if raw is None:
            return JSONResponse({"detail": "Content-Length required"}, status_code=411)
        try:
            size = int(raw)
        except ValueError:
            return JSONResponse({"detail": "Invalid Content-Length"}, status_code=400)
        limit = 4 * 1024 * 1024 if request.url.path in ("/analyze/sampled", "/analyze/decode-video", "/analyze/original-video") else MAX_BYTES + 1024 * 1024
        if size < 0 or size > limit:
            return JSONResponse({"detail": "Request too large"}, status_code=413)
    return await call_next(request)


@app.get("/health")
def health():
    required = ["models/model.h5", "models/temporal_lstm_model.h5", "aasist/models/weights/AASIST-L.pth"]
    present = all((ROOT / p).is_file() for p in required)
    return JSONResponse({"status": "ok" if present else "missing_checkpoints", "checkpoints_present": present}, status_code=200 if present else 503)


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


@app.post("/analyze/sampled")
async def analyze_sampled(request: Request):
    """Adapter for the frontend's bounded JPEG frames and 16 kHz WAV clip."""
    import binascii
    if not SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Detector busy")
    try:
        try:
            raw = await request.body()
            if len(raw) > 4 * 1024 * 1024:
                raise HTTPException(413, "Request too large")
            body = json.loads(raw)
            if not isinstance(body, dict):
                raise ValueError()
            kind, frames, audio = body.get("kind"), body.get("frames"), body.get("audio")
            counts = {"image": 1, "video": 30, "audio": 0}
            if kind not in counts or not isinstance(frames, list) or len(frames) != counts[kind]:
                raise ValueError()
            if kind == "image" and audio is not None or kind == "audio" and not audio:
                raise ValueError()
            if audio is not None and (not isinstance(audio, str) or len(audio) > 2500000):
                raise ValueError()
            with tempfile.TemporaryDirectory(prefix="deepsentry-sampled-") as directory:
                root = Path(directory)
                paths = []
                for index, value in enumerate(frames):
                    limit = 1500000 if kind == "image" else 40000
                    if not isinstance(value, str) or len(value) > limit or not value.startswith("data:image/jpeg;base64,"):
                        raise ValueError()
                    image = base64.b64decode(value.split(",", 1)[1], validate=True)
                    if not image or not image.startswith(b"\xff\xd8"):
                        raise ValueError()
                    path = root / f"frame-{index:02d}.jpg"
                    path.write_bytes(image)
                    paths.append(str(path))
                audio_path = None
                if audio is not None:
                    wav = base64.b64decode(audio, validate=True)
                    if len(wav) < 44 or wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
                        raise ValueError()
                    audio_path = root / "audio.wav"
                    audio_path.write_bytes(wav)
                manifest = root / "manifest.json"
                manifest.write_text(json.dumps({"kind": kind, "frames": paths, "audio": str(audio_path) if audio_path else None}))
                return await run_in_threadpool(infer, "sampled", manifest, root / "output")
        except (ValueError, TypeError, KeyError, binascii.Error):
            raise HTTPException(422, "Expected one JPEG for image, exactly 30 JPEGs for video, or a WAV clip for audio")
    finally:
        SLOTS.release()


@app.post("/analyze/decode-video")
@app.post("/analyze/original-video")
async def decode_video_compatibility(request: Request):
    """Private, authenticated compatibility route; temporary original bytes only."""
    import binascii
    if not SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Detector busy")
    try:
        raw = await request.body()
        if len(raw) > 4 * 1024 * 1024:
            raise HTTPException(413, "Compatibility upload too large")
        try:
            body = json.loads(raw)
            if not isinstance(body, dict) or not isinstance(body.get("video"), str):
                raise ValueError()
            data = base64.b64decode(body["video"], validate=True)
            if not data or len(data) > MAX_FALLBACK_BYTES:
                raise HTTPException(413, "Compatibility upload exceeds 2 MiB")
        except (ValueError, TypeError, binascii.Error):
            raise HTTPException(422, "Invalid compatibility upload")
        with tempfile.TemporaryDirectory(prefix="deepsentry-decode-") as directory:
            path = Path(directory) / "original.video"
            path.write_bytes(data)
            try:
                if request.url.path == "/analyze/original-video":
                    return await run_in_threadpool(infer, "original-video", path, Path(directory) / "output")
                return await run_in_threadpool(decode_video, path)
            except subprocess.TimeoutExpired:
                raise HTTPException(504, "Compatibility decoding timed out")
            except (ValueError, KeyError, TypeError, subprocess.CalledProcessError):
                raise HTTPException(422, "Cannot decode this video within compatibility limits; try H.264 MP4")
    finally:
        SLOTS.release()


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


@app.get("/internal/diagnostic-fixture")
def diagnostic_fixture():
    """Private, authenticated fixed fixture; no user input or stored user data."""
    import io
    import math
    import struct
    import wave
    face = Path("/opt/diagnostics/face.jpg")
    if not face.is_file():
        raise HTTPException(503, "Diagnostic fixture unavailable")
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(b"".join(struct.pack("<h", int(10000 * math.sin(2 * math.pi * 440 * i / 16000))) for i in range(80000)))
    return {"frame": "data:image/jpeg;base64," + base64.b64encode(face.read_bytes()).decode("ascii"),
            "audio": base64.b64encode(output.getvalue()).decode("ascii")}
