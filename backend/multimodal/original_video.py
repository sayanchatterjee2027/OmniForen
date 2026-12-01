"""Experimental compatibility inference on original-resolution video frames."""
import base64
import json
import math
import subprocess
import wave
from pathlib import Path

import cv2
import numpy as np

from multimodal.video_decode import INPUT_OPTIONS, MAX_DURATION, MAX_RESPONSE_BYTES
from multimodal.multimodal_detection import detect_visual, detect_audio, independent_results, TARGET_SR


def analyze_original_video(path, output_dir):
    path = str(Path(path).resolve())
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    metadata = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", *INPUT_OPTIONS, "-show_streams", "-show_format", "-of", "json", path],
        timeout=20, stderr=subprocess.DEVNULL))
    video = next((s for s in metadata["streams"] if s["codec_type"] == "video"
                  and not s.get("disposition", {}).get("attached_pic")), None)
    if video is None:
        raise ValueError("No video stream")
    duration = float(metadata["format"]["duration"])
    width, height = int(video["width"]), int(video["height"])
    if not math.isfinite(duration) or not 0 < duration <= MAX_DURATION:
        raise ValueError("Compatibility inference requires video up to 60 seconds")
    if width <= 0 or height <= 0 or width * height > 16777216:
        raise ValueError("Unsupported video dimensions")
    captured = []

    def capture(index, frame, timestamp, fps):
        # Original-resolution face detection and face crop have already
        # happened. Only the report image is downscaled, not model input.
        if not math.isfinite(fps) or fps <= 0:
            raise ValueError("Video frame rate unavailable")
        if not math.isfinite(timestamp) or timestamp < 0 or (index > 0 and timestamp == 0):
            timestamp = index / fps
        if timestamp > duration + 1 / fps:
            raise ValueError("Invalid frame timestamp")
        h, w = frame.shape[:2]
        scale = min(1, 384 / max(h, w))
        display = cv2.resize(frame, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
        captured.append((index, min(timestamp, duration), display))

    visual = detect_visual(path, output_dir, evidence_callback=capture)
    if len(captured) != 30:
        raise RuntimeError("Incomplete original frame evidence")
    audio_stream = next((s for s in metadata["streams"] if s["codec_type"] == "audio"), None)
    audio, audio_preview, audio_duration = None, None, None
    if audio_stream is not None:
        # Use the original offline 16 kHz mono PCM preparation. Score
        # every accepted window; only acoustic display data is capped.
        pcm = subprocess.check_output(
            ["ffmpeg", "-nostdin", "-v", "error", "-threads", "2", *INPUT_OPTIONS, "-i", path,
             "-map", f"0:{audio_stream['index']}", "-vn", "-ac", "1", "-ar", str(TARGET_SR),
             "-t", "61", "-f", "s16le", "pipe:1"], timeout=30, stderr=subprocess.DEVNULL)
        if not pcm or len(pcm) % 2 or len(pcm) > MAX_DURATION * TARGET_SR * 2:
            raise ValueError("Audio unavailable or exceeds compatibility limit")
        audio_duration = len(pcm) / (2 * TARGET_SR)
        def write_wav(destination, samples):
            with wave.open(destination, "wb") as out:
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(TARGET_SR)
                out.writeframes(samples)
        audio_path = str(output_dir / "audio.wav")
        write_wav(audio_path, pcm)
        audio = detect_audio(audio_path)
        import io
        buffer = io.BytesIO()
        write_wav(buffer, pcm[:30 * TARGET_SR * 2])
        audio_preview = base64.b64encode(buffer.getvalue()).decode("ascii")

    # The detector's sequence order is preserved even if nearby-frame
    # recovery chose a slightly earlier timestamp for one sequence slot.
    result = independent_results("video", visual, audio, visual.pop("gradcam", None))
    result["visual"]["summary"] = "Original-resolution server face selection and trained temporal classifier; only display frames are reduced."
    # Reserve space for actual model evidence, WAV preview and optional JPEG overlay.
    for max_dim in (384, 256, 192, 128):
        frames = []
        for index, timestamp, frame in captured:
            h, w = frame.shape[:2]
            scale = min(1, max_dim / max(h, w))
            display = frame if scale == 1 else cv2.resize(frame, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
            ok, encoded = cv2.imencode(".png", display, [cv2.IMWRITE_PNG_COMPRESSION, 3])
            if not ok:
                raise ValueError("Could not encode report frame")
            frames.append({"t": timestamp, "sourceIndex": index,
                           "image": "data:image/png;base64," + base64.b64encode(encoded.tobytes()).decode("ascii")})
        reply = {**result, "frames": frames, "duration": duration, "width": width, "height": height,
                 "audioPreview": audio_preview, "audioDuration": audio_duration,
                 "audioSampleRate": int(audio_stream["sample_rate"]) if audio_stream else None}
        if len(json.dumps(reply, allow_nan=False)) <= MAX_RESPONSE_BYTES - 250000:
            return reply
    raise ValueError("Original inference report exceeds compatibility transfer limit")
