"""Load trusted legacy Keras checkpoints without altering the originals."""
import json
import shutil
import tempfile
from functools import lru_cache
from pathlib import Path

import h5py


@lru_cache(maxsize=2)
def load_classifier(path, sequence_length):
    # Keras 2.10 saved time_major=False, which Keras 3 no longer accepts.
    # Only remove this known, semantically equivalent default.
    import keras

    path = Path(path)
    with h5py.File(path, "r") as original:
        config = json.loads(original.attrs["model_config"])
    changed = False
    for layer in config["config"]["layers"]:
        if layer["class_name"] == "LSTM" and "time_major" in layer["config"]:
            if layer["config"]["time_major"] is not False:
                raise ValueError("Unsupported time-major checkpoint")
            del layer["config"]["time_major"]
            changed = True
    if changed:
        with tempfile.TemporaryDirectory() as directory:
            compatible = Path(directory) / path.name
            shutil.copyfile(path, compatible)
            with h5py.File(compatible, "r+") as handle:
                handle.attrs["model_config"] = json.dumps(config)
            model = keras.models.load_model(compatible, compile=False)
    else:
        model = keras.models.load_model(path, compile=False)
    if tuple(model.input_shape[1:]) != (sequence_length, 2048) or model.output_shape[-1] != 2:
        raise ValueError("Unexpected classifier input or output shape")
    return model
