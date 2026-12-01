"""Inference for frontend-sampled media, preserving original preprocessing."""
import json
import warnings
from pathlib import Path

import cv2
import numpy as np

from multimodal.model_loading import load_classifier
from multimodal.sequence_gradcam import extract_sequence_features, sequence_gradcam
from multimodal.multimodal_detection import (
    VISUAL_MODEL_PATH, IMAGE_MODEL_PATH, SEQUENCE_LENGTH, visual_components, prediction_scores,
    attach_gradcam, generate_gradcam, detect_image, detect_audio, independent_results,
)


def detect_sampled_video(paths, output_dir):
    if len(paths) != SEQUENCE_LENGTH:
        raise ValueError("Exactly 30 sampled frames are required")
    resnet, detector, preprocess_input = visual_components()
    faces = []
    boxes = []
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
        boxes.append({"x": x / frame.shape[1], "y": y / frame.shape[0],
                      "w": crop.shape[1] / frame.shape[1], "h": crop.shape[0] / frame.shape[0]})
        faces.append(cv2.resize(crop, (224, 224)))
    return score_face_sequence(faces, boxes, resnet, preprocess_input, output_dir)


def score_face_sequence(faces, boxes, resnet, preprocess_input, output_dir):
    if len(faces) != SEQUENCE_LENGTH or len(boxes) != SEQUENCE_LENGTH:
        raise ValueError("Exactly 30 face crops and coordinates are required")
    original = np.array(faces, dtype=np.float32)
    batch = preprocess_input(original.copy())
    activations = None
    try:
        features, activations = extract_sequence_features(resnet, batch)
    except Exception as exc:
        warnings.warn(f"Shared feature extraction unavailable; using original path: {exc}", RuntimeWarning)
        features = resnet.predict(batch, batch_size=8, verbose=0)
    if features.shape != (SEQUENCE_LENGTH, 2048):
        raise RuntimeError("Unexpected sampled feature shape")
    model = load_classifier(VISUAL_MODEL_PATH, SEQUENCE_LENGTH)
    result = prediction_scores(model, features[np.newaxis, ...])
    maps = None
    if activations is not None:
        try:
            maps = sequence_gradcam(resnet, model, activations, features)
        except Exception as exc:
            warnings.warn(f"Shared Grad-CAM unavailable; using original per-frame path: {exc}", RuntimeWarning)
        finally:
            del activations
    result = attach_gradcam(result, original[0], batch[0], resnet, model, features, output_dir, boxes[0], heatmap=maps[0] if maps is not None else None)
    # Return genuine evidence for every submitted frame, in sequence order.
    indices = list(range(SEQUENCE_LENGTH))
    evidence = [{"index": index} for index in indices]
    # Independent still-image classifier, NOT a temporal LSTM frame probability.
    try:
        image_model = load_classifier(IMAGE_MODEL_PATH, 1)
        scores = np.asarray(image_model.predict(features[indices, np.newaxis, :], verbose=0))
        if (scores.shape != (len(indices), 2) or not np.isfinite(scores).all()
                or np.any(scores < 0) or not np.allclose(scores.sum(axis=1), 1, atol=1e-5)):
            raise RuntimeError("Invalid frame classifier probabilities")
        for entry, score in zip(evidence, scores):
            entry["fake"] = float(score[1])
    except Exception as exc:
        warnings.warn(f"Frame classifier evidence unavailable: {exc}", RuntimeWarning)
    # Each map differentiates the full-sequence fake score with respect to
    # that exact frame. Fall back to the original method if batching fails.
    for entry in evidence:
        index = entry["index"]
        try:
            heat = result.get("gradcam_map") if index == 0 else None
            if heat is None:
                heat = (maps[index] if maps is not None else generate_gradcam(batch[index], resnet, model, features, frame_index=index)).tolist()
            entry["gradcam_map"] = heat
            entry["gradcam_box"] = boxes[index]
        except Exception as exc:
            warnings.warn(f"Grad-CAM unavailable for sampled frame {index}: {exc}", RuntimeWarning)
    result["frame_evidence"] = evidence
    return result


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
