"""CLI for image, video and audio inference; stdout contains JSON only."""
import argparse
import contextlib
import json
import sys
import tempfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))


def analyze(kind, path, output_dir):
    if kind == "sampled":
        from multimodal.sampled_detection import analyze_sampled
        return analyze_sampled(path, output_dir)
    from multimodal.multimodal_detection import (
        detect_image, detect_visual, detect_audio, late_fusion, extract_audio_from_video
    )
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    path = str(Path(path).resolve())
    if kind == "audio":
        audio = detect_audio(path)
        final = late_fusion(audio)
        final["mode"] = "AUDIO-ONLY"
        return {"type": kind, "audio": audio, "visual": None, "final": final, "mode": final["mode"], "gradcam": None}
    if kind == "image":
        visual = detect_image(path, output_dir)
        audio = None
    elif kind == "video":
        visual = detect_visual(path, output_dir)
        with tempfile.TemporaryDirectory() as audio_dir:
            audio_path = extract_audio_from_video(path, audio_dir)
            audio = detect_audio(audio_path) if audio_path else None
    else:
        raise ValueError("Unsupported detection type")
    gradcam = visual.pop("gradcam", None)
    final = late_fusion(visual, audio)
    return {"type": kind, "visual": visual, "audio": audio, "final": final, "mode": final["mode"], "gradcam": gradcam}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("kind", choices=["image", "video", "audio", "sampled"])
    parser.add_argument("path", type=Path)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    try:
        if not args.path.is_file():
            raise ValueError("Input file not found")
        output_dir = args.output_dir or Path(tempfile.mkdtemp(prefix="deepsentry-"))
        with contextlib.redirect_stdout(sys.stderr):
            result = analyze(args.kind, args.path, output_dir)
        print(json.dumps(result, allow_nan=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
