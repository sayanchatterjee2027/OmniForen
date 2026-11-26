"""Inference for frontend-sampled media, preserving original preprocessing."""
import json
from pathlib import Path

import cv2
import numpy as np

from multimodal.model_loading import load_classifier
from multimodal.multimodal_detection import (
    VISUAL_MODEL_PATH, SEQUENCE_LENGTH, visual_components, prediction_scores,
    attach_gradcam, detect_image, detect_audio, independent_results,
)


def detect_sampled_video(paths, output_dir):
    if len(paths) != SEQUENCE_LENGTH:
        raise ValueError("Exactly 30 sampled frames are required")
    resnet, detector, preprocess_input = visual_components()
    faces = []
    first_box = None
    for index, path in enumerate(paths):
        frame = cv2.imread(str(path))
        if frame is None:
            raise ValueError(f"Could not decode sampled frame {index + 1}")
        detected = detector.detect_faces(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        if not detected:
            raise ValueError(f"No face in sampled frame {index + 1}; use the full-media API for nearby-frame recovery")
        x, y, w, h = map(int, max(detected, key=lambda f: max(0, f["box"][2]) * max(0, f["box"][3]))["box"])
        x, y = max(0, x), max(0, y)
        crop = frame[y:min(frame.shape[0], y + h), x:min(frame.shape[1], x + w)]
        if w <= 0 or h <= 0 or crop.size == 0:
            raise ValueError("Invalid sampled face crop")
        if index == 0:
            first_box = {"x": x / frame.shape[1], "y": y / frame.shape[0],
                         "w": crop.shape[1] / frame.shape[1], "h": crop.shape[0] / frame.shape[0]}
        faces.append(cv2.resize(crop, (224, 224)))
    original = np.array(faces, dtype=np.float32)
    batch = preprocess_input(original.copy())
    features = resnet.predict(batch, batch_size=8, verbose=0)
    if features.shape != (SEQUENCE_LENGTH, 2048):
        raise RuntimeError("Unexpected sampled feature shape")
    model = load_classifier(VISUAL_MODEL_PATH, SEQUENCE_LENGTH)
    result = prediction_scores(model, features[np.newaxis, ...])
    return attach_gradcam(result, original[0], batch[0], resnet, model, features, output_dir, first_box)


def analyze_sampled(manifest, output_dir):
    body = json.loads(Path(manifest).read_text())
    kind, paths, audio_path = body["kind"], body["frames"], body["audio"]
    if kind == "image" and len(paths) == 1 and audio_path is None:
        visual = detect_image(paths[0], output_dir)
    elif kind == "video":
        visual = detect_sampled_video(paths, output_dir)
    elif kind == "audio" and not paths and audio_path:
        visual = None
    else:
        raise ValueError("Invalid sampled input")
    audio = detect_audio(audio_path) if audio_path else None
    gradcam = visual.pop("gradcam", None) if visual else None
    return independent_results(kind, visual, audio, gradcam)
