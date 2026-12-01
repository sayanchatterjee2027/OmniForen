"""Bounded compatibility decoding of original local video bytes, without re-encoding video."""
import base64
import json
import io
import wave
import math
import subprocess
import time
from pathlib import Path

MAX_FALLBACK_BYTES = 2 * 1024 * 1024
MAX_RESPONSE_BYTES = 3500000
MAX_DURATION = 60
FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi"
INPUT_OPTIONS = ["-protocol_whitelist", "file,pipe", "-format_whitelist", FORMATS]


def decode_video(path):
    deadline = time.monotonic() + 75

    def run(args):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired(args, 75)
        return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              timeout=min(remaining, 20), check=True).stdout

    path = str(Path(path).resolve())
    metadata = json.loads(run(["ffprobe", "-v", "error", *INPUT_OPTIONS,
                               "-show_streams", "-show_format", "-of", "json", path]))
    video = next((s for s in metadata["streams"] if s["codec_type"] == "video"
                  and not s.get("disposition", {}).get("attached_pic")), None)
    if video is None:
        raise ValueError("No video stream")
    duration = float(metadata["format"]["duration"])
    width, height = int(video["width"]), int(video["height"])
    if not math.isfinite(duration) or not 0 < duration <= MAX_DURATION:
        raise ValueError("Compatibility decoding supports videos up to 60 seconds")
    if width <= 0 or height <= 0 or width * height > 16777216:
        raise ValueError("Unsupported video dimensions")
    audio = next((s for s in metadata["streams"] if s["codec_type"] == "audio"), None)
    audio_wav = None
    if audio is not None:
        # Preserve the complete track; never silently truncate audio to fit.
        pcm = run(["ffmpeg", "-nostdin", "-v", "error", "-threads", "2",
                   *INPUT_OPTIONS, "-i", path, "-map", f"0:{audio['index']}",
                   "-vn", "-ac", "1", "-ar", "32000", "-t", "61", "-c:a", "pcm_s16le",
                   "-f", "s16le", "pipe:1"])
        if not pcm or len(pcm) > MAX_DURATION * 32000 * 2 or len(pcm) % 2:
            raise ValueError("Audio stream exceeds compatibility limits or could not be decoded")
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(32000)
            wav.writeframes(pcm)
        audio_wav = base64.b64encode(buffer.getvalue()).decode("ascii")
    # Decode each requested frame once. Use lossless PNG transfer; reduce
    # diagnostic resolution only if needed to fit the bounded response.
    import cv2
    import numpy as np
    decoded = []
    # A requested time near EOF can be later than the last frame's PTS.
    # Retry slightly earlier, retaining the actual requested seek timestamp.
    from fractions import Fraction
    try:
        fps = float(Fraction(video.get("avg_frame_rate", "0/1")))
    except (ValueError, ZeroDivisionError):
        fps = 0.0
    frame_period = 1 / fps if math.isfinite(fps) and fps > 0 else 0.1

    def image_at(t):
        return run(["ffmpeg", "-nostdin", "-v", "error", "-threads", "2",
                    *INPUT_OPTIONS, "-ss", str(t), "-i", path,
                    "-map", f"0:{video['index']}", "-frames:v", "1",
                    "-vf", "scale=w='min(384,iw)':h='min(384,ih)':force_original_aspect_ratio=decrease",
                    "-threads", "1", "-c:v", "png", "-f", "image2pipe", "pipe:1"])

    for index in range(30):
        t = max(0, min(duration - 0.05, duration * (index + 0.5) / 30))
        image = image_at(t)
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            t = max(0, t - frame_period)
            if decoded and t <= decoded[-1][0]:
                t = (decoded[-1][0] + max(0, min(duration - 0.05, duration * (index + 0.5) / 30))) / 2
            image = image_at(t)
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("A sampled frame could not be decoded")
        decoded.append((t, image))
    for max_dim in (384, 256, 192, 128):
        frames = []
        size = len(audio_wav or "")
        for t, image in decoded:
            if max_dim < 384:
                mat = cv2.imdecode(np.frombuffer(image, np.uint8), cv2.IMREAD_COLOR)
                if mat is None:
                    raise ValueError("A sampled frame could not be decoded")
                h, w = mat.shape[:2]
                scale = min(1, max_dim / max(h, w))
                mat = cv2.resize(mat, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
                ok, encoded = cv2.imencode(".png", mat, [cv2.IMWRITE_PNG_COMPRESSION, 3])
                if not ok:
                    raise ValueError("A sampled frame could not be encoded")
                image = encoded.tobytes()
            data = "data:image/png;base64," + base64.b64encode(image).decode("ascii")
            size += len(data) + 100
            if size > MAX_RESPONSE_BYTES:
                break
            frames.append({"t": t, "image": data})
        if len(frames) == 30:
            return {"duration": duration, "width": width, "height": height, "frames": frames,
                    "audio": audio_wav, "audioSampleRate": int(audio["sample_rate"]) if audio else None}
    raise ValueError("Decoded evidence exceeds the compatibility transfer limit")
