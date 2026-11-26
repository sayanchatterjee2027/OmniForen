"""Checkpoint smoke tests: use installed Keras backend; no ResNet download."""
from pathlib import Path

import numpy as np
import pytest

from multimodal.model_loading import load_classifier

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("name,steps", [("model.h5", 1), ("temporal_lstm_model.h5", 30)])
def test_legacy_classifier(name, steps):
    path = ROOT / "models" / name
    before = path.read_bytes()
    model = load_classifier(path, steps)
    pred = model.predict(np.zeros((1, steps, 2048), dtype=np.float32), verbose=0)
    assert pred.shape == (1, 2)
    assert np.isfinite(pred).all()
    assert np.all(pred >= 0)
    assert np.isclose(pred.sum(), 1, atol=1e-5)
    assert path.read_bytes() == before
