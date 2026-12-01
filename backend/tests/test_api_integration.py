"""Network-enabled integration tests: real checkpoints, no mocked detector."""
import base64
import os
import subprocess
import wave
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from skimage import data

from api import app

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("DEEPSENTRY_API_KEY", "ci-only-token")
    monkeypatch.setenv("DEEPSENTRY_REQUIRE_AUTH", "1")
    return TestClient(app, headers={"Authorization": "Bearer ci-only-token"})


@pytest.fixture(scope="module")
def media(tmp_path_factory):
    root = tmp_path_factory.mktemp("media")
    image = root / "face.jpg"
    frame = cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)
    assert cv2.imwrite(str(image), frame)
    video = root / "face.mp4"
    # A static face repeated for a pipeline smoke test, not a temporal accuracy test.
    writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"mp4v"), 10, (frame.shape[1], frame.shape[0]))
    assert writer.isOpened()
    for _ in range(40):
        writer.write(frame)
    writer.release()
    audio = root / "tone.wav"
    samples = (np.sin(2 * np.pi * 440 * np.arange(80000) / 16000) * 10000).astype("<i2")
    with wave.open(str(audio), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(16000)
        out.writeframes(samples.tobytes())
    combined = root / "combined.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-i", str(audio), "-c:v", "copy", "-c:a", "aac", "-shortest", str(combined)], check=True)
    return {"image": image, "video": video, "audio": audio, "combined": combined}


def assert_scores(scores):
    assert 0 <= scores["fake"] <= 1
    assert 0 <= scores["real"] <= 1
    assert scores["real"] + scores["fake"] == pytest.approx(1.0, abs=1e-5)
    assert scores["label"] == ("DEEPFAKE" if scores["fake"] >= 0.5 else "REAL")


def test_health_and_auth(client):
    assert client.get("/health").json()["checkpoints_present"] is True
    response = client.post("/analyze/audio", headers={"Authorization": "Bearer wrong"}, files={"file": ("x.wav", b"x")})
    assert response.status_code == 401
    assert client.post("/analyze/audio", files={"file": ("x.exe", b"x")}).status_code == 415
    assert client.post("/analyze/audio", files={"file": ("x.wav", b"")}).status_code == 400


@pytest.mark.parametrize("kind,fixture,mode", [
    ("image", "image", "VISUAL-ONLY"),
    ("video", "video", "VISUAL-ONLY"),
    ("audio", "audio", "AUDIO-ONLY"),
    ("video", "combined", "MULTIMODAL"),
])
def test_real_api_inference(client, media, kind, fixture, mode):
    path = media[fixture]
    with path.open("rb") as handle:
        response = client.post(f"/analyze/{kind}", files={"file": (path.name, handle)})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["mode"] == mode
    assert "final" not in result
    if kind != "audio":
        assert_scores(result["visual"])
        assert result["gradcam"].startswith("data:image/jpeg;base64,")
        raw = base64.b64decode(result["gradcam"].split(",", 1)[1], validate=True)
        assert cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR) is not None
    if kind == "audio" or fixture == "combined":
        assert_scores(result["audio"])


def test_sampled_rejects_eight_frames(client):
    response = client.post("/analyze/sampled", json={"kind": "video", "frames": ["x"] * 8, "audio": None})
    assert response.status_code == 422


@pytest.mark.parametrize("kind", ["image", "video", "audio"])
def test_sampled_frontend_api(client, media, kind):
    frame = cv2.imread(str(media["image"]))
    frame = cv2.resize(frame, (320, 320))
    ok, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 60])
    assert ok
    encoded = "data:image/jpeg;base64," + base64.b64encode(jpeg).decode("ascii")
    assert len(encoded) <= 40000
    frames = [encoded] * (30 if kind == "video" else 1 if kind == "image" else 0)
    audio = base64.b64encode(media["audio"].read_bytes()).decode("ascii") if kind != "image" else None
    response = client.post("/analyze/sampled", json={"kind": kind, "frames": frames, "audio": audio})
    assert response.status_code == 200, response.text
    result = response.json()
    assert "final" not in result
    if kind != "audio":
        assert_scores(result["visual"])
        assert result["gradcam"].startswith("data:image/jpeg;base64,")
        visual = result["visual"]
        grid = np.asarray(visual["gradcam_map"])
        assert grid.shape == (7, 7)
        assert np.isfinite(grid).all() and (grid >= 0).all() and (grid <= 1).all()
        box = visual["gradcam_box"]
        assert 0 <= box["x"] < 1 and 0 <= box["y"] < 1
        assert 0 < box["w"] <= 1 and 0 < box["h"] <= 1
        assert box["x"] + box["w"] <= 1.000001 and box["y"] + box["h"] <= 1.000001
        assert visual["key_frame"] == 0
        if kind == "video":
            entries = visual["frame_evidence"]
            assert [e["index"] for e in entries] == list(range(30))
            for entry in entries:
                assert 0 <= entry["fake"] <= 1
                grid = np.asarray(entry["gradcam_map"])
                assert grid.shape == (7, 7)
                assert np.isfinite(grid).all() and (grid >= 0).all() and (grid <= 1).all()
            assert entries[0]["gradcam_map"] == visual["gradcam_map"]
    if kind != "image":
        assert_scores(result["audio"])
        segments = result["audio"]["segments"]
        assert len(segments) == 1  # 5s fixture: trailing 0.9625s is discarded
        assert segments[0]["start"] == 0
        assert segments[0]["end"] == pytest.approx(64600 / 16000)
        assert segments[0]["fake"] == pytest.approx(result["audio"]["fake"])


def test_disagreeing_tracks_keep_original_scores():
    from multimodal.multimodal_detection import independent_results
    result = independent_results("video", {"real": 0.9, "fake": 0.1}, {"real": 0.1, "fake": 0.9})
    assert result["visual"] == {"real": 0.9, "fake": 0.1, "label": "REAL"}
    assert result["audio"] == {"real": 0.1, "fake": 0.9, "label": "DEEPFAKE"}
    assert "final" not in result


def test_compatibility_decodes_mp4v_without_audio(client, media):
    encoded = base64.b64encode(media["video"].read_bytes()).decode("ascii")
    reply = client.post("/analyze/decode-video", json={"video": encoded})
    assert reply.status_code == 200, reply.text
    data = reply.json()
    assert data["audio"] is None
    assert data["duration"] == pytest.approx(4.0, abs=.1)
    assert len(data["frames"]) == 30
    assert all(f["image"].startswith("data:image/png;base64,") for f in data["frames"])
    assert all(a["t"] < b["t"] for a, b in zip(data["frames"], data["frames"][1:]))
    for frame in data["frames"]:
        raw = base64.b64decode(frame["image"].split(",", 1)[1])
        assert cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR) is not None
    assert client.post("/analyze/decode-video", headers={"Authorization": "Bearer wrong"}, json={"video": encoded}).status_code == 401
    assert client.post("/analyze/decode-video", json={"video": "!!!"}).status_code == 422


def test_shared_sequence_gradcam_matches_original():
    from multimodal.multimodal_detection import (
        VISUAL_MODEL_PATH, generate_gradcam, visual_components, prediction_scores,
    )
    from multimodal.model_loading import load_classifier
    from multimodal.sequence_gradcam import extract_sequence_features, sequence_gradcam

    resnet, _, preprocess = visual_components()
    model = load_classifier(VISUAL_MODEL_PATH, 30)
    face = cv2.resize(cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)[55:180, 165:290], (224, 224))
    # Distinct image inputs and timestamps; not 30 copies of a single map.
    raw = np.stack([np.roll(face, i - 15, axis=1) for i in range(30)]).astype(np.float32)
    batch = preprocess(raw.copy())
    reference = resnet.predict(batch, batch_size=8, verbose=0)
    features, activations = extract_sequence_features(resnet, batch)
    np.testing.assert_allclose(features, reference, atol=1e-5, rtol=1e-5)
    scores = prediction_scores(model, features[None])
    expected = prediction_scores(model, reference[None])
    assert scores["fake"] == pytest.approx(expected["fake"], abs=1e-5)
    maps = sequence_gradcam(resnet, model, activations, features)
    assert maps.shape == (30, 7, 7)
    assert np.isfinite(maps).all() and (maps >= 0).all() and (maps <= 1).all()
    for index in (0, 14, 29):
        old = generate_gradcam(batch[index], resnet, model, reference, frame_index=index)
        np.testing.assert_allclose(maps[index], old, atol=0.005, rtol=0.01)

@pytest.mark.parametrize("fixture", ["video", "combined"])
def test_original_compatibility_matches_offline(client, media, fixture):
    path = media[fixture]
    offline = client.post("/analyze/video", files={"file": (path.name, path.read_bytes())})
    assert offline.status_code == 200, offline.text
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    response = client.post("/analyze/original-video", json={"video": encoded})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["visual"]["fake"] == pytest.approx(offline.json()["visual"]["fake"], abs=1e-5)
    assert result["visual"]["label"] == offline.json()["visual"]["label"]
    assert len(result["frames"]) == 30
    assert [e["index"] for e in result["visual"]["frame_evidence"]] == list(range(30))
    assert all("gradcam_map" in e and "fake" in e for e in result["visual"]["frame_evidence"])
    assert len({f["sourceIndex"] for f in result["frames"]}) == 30
    if fixture == "combined":
        assert result["audio"]["fake"] == pytest.approx(offline.json()["audio"]["fake"], abs=1e-5)
        assert result["audio"]["segments"] == offline.json()["audio"]["segments"]
        assert result["audioPreview"]
    else:
        assert result["audio"] is None and result["audioPreview"] is None
