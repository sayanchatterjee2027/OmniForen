import sys
import os

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, PROJECT_ROOT)

import cv2
import numpy as np
from pathlib import Path
from functools import lru_cache
import tempfile
import warnings
from multimodal.model_loading import load_classifier

import subprocess
import torch
import torch.nn.functional as F
from aasist.models.AASIST import Model


# ============================================================
# SETTINGS
# ============================================================

# IMPORTANT:
# This is the actual Temporal LSTM model trained on
# sequences of 30 frames.
VISUAL_MODEL_PATH = Path(PROJECT_ROOT) / "models/temporal_lstm_model.h5"
IMAGE_MODEL_PATH = Path(PROJECT_ROOT) / "models/model.h5"

AASIST_MODEL_PATH = Path(PROJECT_ROOT) / "aasist/models/weights/AASIST-L.pth"

TARGET_SR = 16000
TARGET_SAMPLES = 64600

# Temporal sequence length used during training
SEQUENCE_LENGTH = 30


# ============================================================
# VISUAL DETECTION FUNCTION
# ============================================================

@lru_cache(maxsize=1)
def visual_components():
    from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
    from mtcnn import MTCNN
    return ResNet50(weights="imagenet", include_top=False, pooling="avg"), MTCNN(), preprocess_input


def prediction_scores(model, features):
    prediction = np.asarray(model.predict(features, verbose=0))
    if prediction.shape != (1, 2) or not np.isfinite(prediction).all():
        raise RuntimeError("Invalid classifier output")
    if not np.isclose(prediction.sum(), 1.0, atol=1e-5) or np.any(prediction < 0):
        raise RuntimeError("Invalid classifier probabilities")
    return {"real": float(prediction[0, 0]), "fake": float(prediction[0, 1])}


def attach_gradcam(result, face, preprocessed, resnet, model, features, output_dir, face_box=None, heatmap=None):
    if output_dir is None:
        return result
    try:
        output_dir = Path(output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)
        if heatmap is None:
            heatmap = generate_gradcam(preprocessed, resnet, model, features)
        output_path = output_dir / "gradcam_frame_01.jpg"
        create_gradcam_overlay(face, heatmap, str(output_path))
        result["gradcam"] = str(output_path.resolve())
        if face_box is not None:
            # Exact analysed crop and the unmodified normalized activation grid.
            result["gradcam_map"] = heatmap.tolist()
            result["gradcam_box"] = face_box
            result["key_frame"] = 0
    except Exception as exc:
        warnings.warn(f"Grad-CAM unavailable: {exc}", RuntimeWarning)
        result["gradcam"] = None
    return result


def detect_image(image_path, output_dir=None):
    # Same BGR feature preprocessing and largest-face policy as training.
    frame = cv2.imread(str(image_path))
    if frame is None:
        raise ValueError("Could not decode image")
    resnet, detector, preprocess_input = visual_components()
    faces = detector.detect_faces(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    if not faces:
        raise ValueError("No detectable face in image")
    x, y, w, h = map(int, max(faces, key=lambda f: max(0, f["box"][2]) * max(0, f["box"][3]))["box"])
    x, y = max(0, x), max(0, y)
    crop = frame[y:min(frame.shape[0], y + h), x:min(frame.shape[1], x + w)]
    if w <= 0 or h <= 0 or crop.size == 0:
        raise ValueError("Invalid face crop")
    face = cv2.resize(crop, (224, 224))
    batch = preprocess_input(np.array([face], dtype=np.float32))
    features = resnet.predict(batch, verbose=0)
    if features.shape != (1, 2048):
        raise RuntimeError("Unexpected ResNet feature shape")
    model = load_classifier(IMAGE_MODEL_PATH, 1)
    result = prediction_scores(model, features[np.newaxis, ...])
    box = {"x": x / frame.shape[1], "y": y / frame.shape[0],
           "w": crop.shape[1] / frame.shape[1], "h": crop.shape[0] / frame.shape[0]}
    return attach_gradcam(result, face, batch[0], resnet, model, features, output_dir, box)


def detect_visual(video_path, output_dir=None, evidence_callback=None):

    # --------------------------------------------------------
    # LOAD TEMPORAL LSTM MODEL
    # --------------------------------------------------------

    model = load_classifier(VISUAL_MODEL_PATH, SEQUENCE_LENGTH)
    resnet, detector, preprocess_input = visual_components()

    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():
        raise RuntimeError(
            f"Could not open video: {video_path}"
        )

    # --------------------------------------------------------
    # GET TOTAL NUMBER OF FRAMES
    # --------------------------------------------------------

    total_video_frames = int(
        cap.get(cv2.CAP_PROP_FRAME_COUNT)
    )

    if total_video_frames < SEQUENCE_LENGTH:
        cap.release()

        raise RuntimeError(
            f"Video has only {total_video_frames} frames. "
            f"At least {SEQUENCE_LENGTH} frames are required."
        )

    print(
        f"Total video frames: {total_video_frames}"
    )

    # --------------------------------------------------------
    # SELECT INITIAL 30 FRAMES UNIFORMLY
    # ACROSS THE ENTIRE VIDEO
    # --------------------------------------------------------

    initial_indices = np.linspace(
        0,
        total_video_frames - 1,
        SEQUENCE_LENGTH
    ).astype(int)

    print(
        f"Target: {SEQUENCE_LENGTH} usable face frames."
    )

    # --------------------------------------------------------
    # COLLECT FACE IMAGES
    # --------------------------------------------------------

    face_images = []

    used_frame_indices = []
    evidence_boxes = []
    fps = float(cap.get(cv2.CAP_PROP_FPS)) if evidence_callback else 0

    # Search range around each selected frame.
    # This allows MTCNN to recover if one frame has
    # no detectable face.
    SEARCH_RADIUS = 5

    for target_number, target_index in enumerate(initial_indices):

        face_found = False

        # ----------------------------------------------------
        # CREATE NEARBY FRAME SEARCH ORDER
        # ----------------------------------------------------

        candidate_indices = [target_index]

        for offset in range(1, SEARCH_RADIUS + 1):

            before = target_index - offset
            after = target_index + offset

            if before >= 0:
                candidate_indices.append(before)

            if after < total_video_frames:
                candidate_indices.append(after)

        # ----------------------------------------------------
        # TRY TARGET FRAME AND NEARBY FRAMES
        # ----------------------------------------------------

        for frame_index in candidate_indices:

            # Avoid using the exact same frame twice
            if frame_index in used_frame_indices:
                continue

            # ------------------------------------------------
            # SEEK TO FRAME
            # ------------------------------------------------

            cap.set(
                cv2.CAP_PROP_POS_FRAMES,
                int(frame_index)
            )

            ret, frame = cap.read()

            if not ret:
                continue

            # ------------------------------------------------
            # BGR → RGB FOR MTCNN
            # ------------------------------------------------

            rgb = cv2.cvtColor(
                frame,
                cv2.COLOR_BGR2RGB
            )

            # ------------------------------------------------
            # DETECT FACES
            # ------------------------------------------------

            results = detector.detect_faces(rgb)

            if len(results) == 0:
                continue

            # ------------------------------------------------
            # SELECT LARGEST FACE
            # ------------------------------------------------

            largest = max(
                results,
                key=lambda x: max(0, x["box"][2])
                * max(0, x["box"][3])
            )

            x, y, w, h = largest["box"]

            # ------------------------------------------------
            # SAFE FACE COORDINATES
            # ------------------------------------------------

            x = max(0, int(x))
            y = max(0, int(y))
            w = int(w)
            h = int(h)

            x2 = min(
                frame.shape[1],
                x + w
            )

            y2 = min(
                frame.shape[0],
                y + h
            )

            # ------------------------------------------------
            # VALIDATE CROP
            # ------------------------------------------------

            if x2 <= x or y2 <= y:
                continue

            # ------------------------------------------------
            # CROP FACE
            # ------------------------------------------------

            face = frame[
                y:y2,
                x:x2
            ]

            if face.size == 0:
                continue

            # ------------------------------------------------
            # RESIZE FACE TO 224 × 224
            # ------------------------------------------------

            face = cv2.resize(
                face,
                (224, 224)
            )

            # ------------------------------------------------
            # SAVE FACE
            # ------------------------------------------------

            face_images.append(face)
            used_frame_indices.append(frame_index)
            if evidence_callback is not None:
                box = {"x": x / frame.shape[1], "y": y / frame.shape[0],
                       "w": (x2 - x) / frame.shape[1], "h": (y2 - y) / frame.shape[0]}
                evidence_boxes.append(box)
                try:
                    evidence_callback(int(frame_index), frame, float(cap.get(cv2.CAP_PROP_POS_MSEC)) / 1000, fps)
                except Exception:
                    cap.release()
                    raise

            face_found = True

            break

        # ----------------------------------------------------
        # CHECK WHETHER A FACE WAS FOUND
        # ----------------------------------------------------

        if not face_found:

            cap.release()

            raise RuntimeError(
                f"Could not find a detectable face near "
                f"selected frame {target_index} "
                f"({target_number + 1}/{SEQUENCE_LENGTH}). "
                f"Obtained only {len(face_images)} usable "
                f"face frames."
            )

    # --------------------------------------------------------
    # RELEASE VIDEO
    # --------------------------------------------------------

    cap.release()

    # --------------------------------------------------------
    # CHECK EXACT NUMBER OF FACE FRAMES
    # --------------------------------------------------------

    if len(face_images) != SEQUENCE_LENGTH:

        raise RuntimeError(
            f"Expected {SEQUENCE_LENGTH} face frames, "
            f"but obtained {len(face_images)}."
        )

    print(
        f"Face sequence shape: "
        f"{np.array(face_images).shape}"
    )

    # --------------------------------------------------------
    # CONVERT TO NUMPY ARRAY
    # --------------------------------------------------------

    if evidence_callback is not None:
        from multimodal.sampled_detection import score_face_sequence
        return score_face_sequence(face_images, evidence_boxes, resnet, preprocess_input, output_dir)

    faces_array = np.array(
        face_images,
        dtype=np.float32
    )

    # Keep the original face images for Grad-CAM visualization
    original_faces_array = faces_array.copy()

    # Expected:
    # (30, 224, 224, 3)

    # --------------------------------------------------------
    # RESNET-50 PREPROCESSING
    # --------------------------------------------------------

    faces_array = preprocess_input(
        faces_array
    )

    # --------------------------------------------------------
    # EXTRACT RESNET-50 FEATURES
    # --------------------------------------------------------

    features = resnet.predict(
        faces_array,
        batch_size=8,
        verbose=0
    )

    print(
        f"ResNet feature shape: {features.shape}"
    )

    # Expected:
    # (30, 2048)

    # --------------------------------------------------------
    # VERIFY FEATURE SHAPE
    # --------------------------------------------------------

    if features.shape != (
        SEQUENCE_LENGTH,
        2048
    ):

        raise RuntimeError(
            f"Unexpected ResNet feature shape: "
            f"{features.shape}. "
            f"Expected "
            f"({SEQUENCE_LENGTH}, 2048)."
        )

    # --------------------------------------------------------
    # CREATE TEMPORAL LSTM INPUT
    # --------------------------------------------------------

    X_test = np.expand_dims(
        features,
        axis=0
    )

    print(
        f"Temporal LSTM input shape: "
        f"{X_test.shape}"
    )

    # Expected:
    # (1, 30, 2048)

    # --------------------------------------------------------
    # VERIFY LSTM INPUT SHAPE
    # --------------------------------------------------------

    if X_test.shape != (
        1,
        SEQUENCE_LENGTH,
        2048
    ):

        raise RuntimeError(
            f"Unexpected LSTM input shape: "
            f"{X_test.shape}. "
            f"Expected "
            f"(1, {SEQUENCE_LENGTH}, 2048)."
        )

    # --------------------------------------------------------
    # TEMPORAL LSTM PREDICTION
    # --------------------------------------------------------

    result = prediction_scores(model, X_test)
    return attach_gradcam(result, original_faces_array[0], faces_array[0], resnet, model, features, output_dir)


def generate_gradcam(face_image, resnet_model, lstm_model, feature_sequence, frame_index=0):
    """
    Generate Grad-CAM heatmap for the FAKE prediction.

    face_image:
        One preprocessed 224x224 face image.

    resnet_model:
        ResNet-50 feature extractor.

    lstm_model:
        Trained temporal LSTM classifier.

    feature_sequence:
        ResNet features for the complete 30-frame sequence.
    """

    import tensorflow as tf

    # Create a ResNet model that outputs the final convolutional feature maps
    # and the pooled 2048-dimensional features.
    grad_model = tf.keras.models.Model(
        inputs=resnet_model.input,
        outputs=[
            resnet_model.get_layer("conv5_block3_out").output,
            resnet_model.output
        ]
    )

    # Convert image to TensorFlow tensor
    image_tensor = tf.cast(face_image, tf.float32)
    image_tensor = tf.expand_dims(image_tensor, axis=0)

    with tf.GradientTape() as tape:

        # Forward pass through ResNet
        conv_outputs, pooled_features = grad_model(image_tensor)

        # Copy the complete 30-frame feature sequence
        sequence = tf.convert_to_tensor(
            feature_sequence,
            dtype=tf.float32
        )

        # Replace the selected frame's 2048 features
        sequence = tf.tensor_scatter_nd_update(
            sequence,
            indices=[[frame_index]],
            updates=[pooled_features[0]]
        )

        # LSTM expects shape: (batch, 30, 2048)
        sequence = tf.expand_dims(sequence, axis=0)

        # LSTM prediction
        predictions = lstm_model(sequence)

        # FAKE class = index 1
        fake_score = predictions[:, 1]

    # Calculate gradients of FAKE score
    grads = tape.gradient(fake_score, conv_outputs)
    if grads is None:
        raise RuntimeError("Grad-CAM gradient unavailable")

    # Global average pooling of gradients
    pooled_grads = tf.reduce_mean(
        grads,
        axis=(0, 1, 2)
    )

    # Remove batch dimension
    conv_outputs = conv_outputs[0]

    # Weighted combination of feature maps
    heatmap = tf.reduce_sum(
        conv_outputs * pooled_grads,
        axis=-1
    )

    # ReLU: keep only positive contributions
    heatmap = tf.maximum(heatmap, 0)

    # Normalize between 0 and 1
    max_value = tf.reduce_max(heatmap)

    heatmap = tf.math.divide_no_nan(heatmap, max_value)

    return heatmap.numpy()
def create_gradcam_overlay(face_image, heatmap, output_path):
    """
    Create and save a Grad-CAM heatmap overlay.

    face_image:
        Original 224x224 face image.

    heatmap:
        Grad-CAM heatmap with values between 0 and 1.

    output_path:
        Path where the overlay image will be saved.
    """

    # --------------------------------------------------------
    # CONVERT FACE IMAGE TO UINT8
    # --------------------------------------------------------

    face_image = np.clip(
        face_image,
        0,
        255
    ).astype(np.uint8)

    # --------------------------------------------------------
    # RESIZE GRAD-CAM HEATMAP
    # --------------------------------------------------------

    heatmap_resized = cv2.resize(
        heatmap,
        (face_image.shape[1], face_image.shape[0])
    )

    # --------------------------------------------------------
    # CONVERT HEATMAP TO UINT8
    # --------------------------------------------------------

    heatmap_uint8 = np.uint8(
        255 * heatmap_resized
    )

    # --------------------------------------------------------
    # APPLY COLOR MAP
    # --------------------------------------------------------

    heatmap_color = cv2.applyColorMap(
        heatmap_uint8,
        cv2.COLORMAP_JET
    )

    # --------------------------------------------------------
    # CREATE OVERLAY
    # --------------------------------------------------------

    overlay = cv2.addWeighted(
        face_image,
        0.6,
        heatmap_color,
        0.4,
        0
    )

    # --------------------------------------------------------
    # SAVE IMAGE
    # --------------------------------------------------------

    success = cv2.imwrite(
        output_path,
        overlay
    )

    if not success:
        raise RuntimeError(
            f"Failed to save Grad-CAM image: {output_path}"
        )

    return overlay
# ============================================================
# AUDIO DETECTION FUNCTION
# ============================================================

def load_audio_with_ffmpeg(path):

    command = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-i", path,
        "-ac", "1",
        "-ar", str(TARGET_SR),
        "-f", "s16le",
        "pipe:1"
    ]

    try:

        result = subprocess.run(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True
        )

    except FileNotFoundError:

        raise RuntimeError(
            "FFmpeg was not found. "
            "Make sure FFmpeg is installed and added to PATH."
        )

    except subprocess.CalledProcessError as e:

        error_message = e.stderr.decode(
            "utf-8",
            errors="replace"
        )

        raise RuntimeError(
            f"FFmpeg could not read the audio file:\n"
            f"{error_message}"
        )

    audio = np.frombuffer(
        result.stdout,
        dtype=np.int16
    ).astype(np.float32)

    audio = audio / 32768.0

    return torch.from_numpy(audio)


# ============================================================
# CREATE AUDIO SEGMENTS
# ============================================================

def create_segments(audio):

    segments = []

    total_samples = len(audio)

    for start in range(
        0,
        total_samples,
        TARGET_SAMPLES
    ):

        segment = audio[
            start:start + TARGET_SAMPLES
        ]

        if len(segment) < TARGET_SAMPLES * 0.25:
            break

        if len(segment) < TARGET_SAMPLES:

            padding = (
                TARGET_SAMPLES - len(segment)
            )

            segment = F.pad(
                segment,
                (0, padding)
            )

        segments.append(segment)

    return segments


# ============================================================
# AUDIO DETECTION
# ============================================================

def detect_audio(audio_path):

    # --------------------------------------------------------
    # AASIST-L CONFIGURATION
    # --------------------------------------------------------

    model_config = {

        "architecture": "AASIST",

        "nb_samp": 64600,

        "first_conv": 128,

        "filts": [
            70,
            [1, 32],
            [32, 32],
            [32, 24],
            [24, 24]
        ],

        "gat_dims": [
            24,
            32
        ],

        "pool_ratios": [
            0.4,
            0.5,
            0.7,
            0.5
        ],

        "temperatures": [
            2.0,
            2.0,
            100.0,
            100.0
        ]
    }

    # --------------------------------------------------------
    # LOAD AASIST-L
    # --------------------------------------------------------

    device = torch.device("cpu")

    model = Model(model_config)

    checkpoint = torch.load(
        AASIST_MODEL_PATH,
        map_location=device,
        weights_only=True
    )

    model.load_state_dict(
        checkpoint
    )

    model.to(device)

    model.eval()

    # --------------------------------------------------------
    # LOAD AUDIO
    # --------------------------------------------------------

    audio = load_audio_with_ffmpeg(
        audio_path
    )

    # --------------------------------------------------------
    # CREATE SEGMENTS
    # --------------------------------------------------------

    segments = create_segments(
        audio
    )

    if len(segments) == 0:

        raise RuntimeError(
            "Audio is too short for AASIST-L."
        )

    # --------------------------------------------------------
    # RUN AASIST-L
    # --------------------------------------------------------

    bonafide_scores = []
    spoof_scores = []

    for segment in segments:

        input_audio = (
            segment
            .unsqueeze(0)
            .to(device)
        )

        with torch.no_grad():

            result = model(
                input_audio
            )

        if isinstance(result, tuple):

            logits = result[1]

        else:

            logits = result

        probabilities = torch.softmax(
            logits,
            dim=1
        )

        # --------------------------------
        # IMPORTANT AASIST-L MAPPING
        #
        # Index 1 → Bonafide / REAL
        # Index 0 → Spoof / FAKE
        # --------------------------------

        bonafide_probability = (
            probabilities[0, 1].item()
        )

        spoof_probability = (
            probabilities[0, 0].item()
        )

        bonafide_scores.append(
            bonafide_probability
        )

        spoof_scores.append(
            spoof_probability
        )

    # --------------------------------------------------------
    # AVERAGE AUDIO PREDICTIONS
    # --------------------------------------------------------

    average_bonafide = float(
        np.mean(
            bonafide_scores
        )
    )

    average_spoof = float(
        np.mean(
            spoof_scores
        )
    )

    # --------------------------------------------------------
    # RETURN RESULT
    # --------------------------------------------------------

    return {
        "real": average_bonafide,
        "fake": average_spoof,
        # Actual scored intervals, excluding zero-padding and discarded tails.
        "segments": [
            {"start": i * TARGET_SAMPLES / TARGET_SR,
             "end": min((i + 1) * TARGET_SAMPLES, len(audio)) / TARGET_SR,
             "fake": score}
            for i, score in enumerate(spoof_scores)
        ],
    }


# ============================================================
# INDEPENDENT MODEL RESULTS
# ============================================================

def independent_results(kind, visual=None, audio=None, gradcam=None):
    """Return each track's own probability and verdict; never aggregate tracks."""
    def classify(scores):
        if scores is None:
            return None
        return {**scores, "label": "DEEPFAKE" if scores["fake"] >= 0.5 else "REAL"}

    if visual is None and audio is None:
        raise ValueError("No model prediction available")
    mode = "MULTIMODAL" if visual is not None and audio is not None else (
        "VISUAL-ONLY" if visual is not None else "AUDIO-ONLY"
    )
    return {
        "type": kind, "visual": classify(visual), "audio": classify(audio),
        "mode": mode, "gradcam": gradcam,
    }


# ============================================================
# EXTRACT AUDIO FROM VIDEO
# ============================================================

def extract_audio_from_video(video_path, output_dir):

    audio_path = str(Path(output_dir) / "extracted_audio.wav")

    # --------------------------------------------------------
    # CHECK WHETHER VIDEO CONTAINS AN AUDIO STREAM
    # --------------------------------------------------------

    probe_command = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=index",
        "-of", "csv=p=0",
        video_path
    ]

    try:

        probe_result = subprocess.run(
            probe_command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )

    except FileNotFoundError:

        raise RuntimeError(
            "FFprobe was not found. "
            "Make sure FFmpeg is installed and added to PATH."
        )

    # No audio stream
    if probe_result.returncode != 0:
        raise RuntimeError("FFprobe could not inspect video")
    if not probe_result.stdout.strip():

        print(
            "No audio track detected in the video."
        )

        return None

    # --------------------------------------------------------
    # EXTRACT AUDIO
    # --------------------------------------------------------

    command = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel", "error",
        "-i", video_path,
        "-vn",
        "-ac", "1",
        "-ar", str(TARGET_SR),
        "-acodec", "pcm_s16le",
        audio_path
    ]

    try:

        subprocess.run(
            command,
            check=True
        )

    except FileNotFoundError:

        raise RuntimeError(
            "FFmpeg was not found. "
            "Make sure FFmpeg is installed and added to PATH."
        )

    except subprocess.CalledProcessError as e:

        raise RuntimeError(
            "Could not extract audio from the video."
        )

    return audio_path


# ============================================================
# MAIN TEST
# ============================================================

if __name__ == "__main__":
    from multimodal.run_detection import main
    main()
