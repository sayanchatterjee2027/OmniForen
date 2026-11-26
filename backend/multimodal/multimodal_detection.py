import sys
import os
import matplotlib.pyplot as plt
import tensorflow as tf

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, PROJECT_ROOT)

import cv2
import numpy as np
import tensorflow as tf
from tensorflow.keras.models import load_model
from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
from mtcnn import MTCNN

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
VISUAL_MODEL_PATH = "models/temporal_lstm_model.h5"

AASIST_MODEL_PATH = "aasist/models/weights/AASIST-L.pth"

TARGET_SR = 16000
TARGET_SAMPLES = 64600

# Temporal sequence length used during training
SEQUENCE_LENGTH = 30


# ============================================================
# VISUAL DETECTION FUNCTION
# ============================================================

def detect_visual(video_path):

    # --------------------------------------------------------
    # LOAD TEMPORAL LSTM MODEL
    # --------------------------------------------------------

    model = load_model(VISUAL_MODEL_PATH)

    # --------------------------------------------------------
    # LOAD RESNET-50
    # --------------------------------------------------------

    resnet = ResNet50(
        weights="imagenet",
        include_top=False,
        pooling="avg"
    )
    
    # --------------------------------------------------------
    # LOAD MTCNN
    # --------------------------------------------------------

    detector = MTCNN()

    # --------------------------------------------------------
    # OPEN VIDEO
    # --------------------------------------------------------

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

    prediction = model.predict(
        X_test,
        verbose=0
    )

    # --------------------------------------------------------
    # VISUAL CLASS PROBABILITIES
    #
    # Training labels:
    # 0 = REAL
    # 1 = FAKE
    # --------------------------------------------------------

    real_probability = float(
        prediction[0][0]
    )

    fake_probability = float(
        prediction[0][1]
    )

    # --------------------------------------------------------
    # DISPLAY VISUAL RESULT
    # --------------------------------------------------------

    print("\nVisual Temporal LSTM Result:")

    print(
        f"REAL : {real_probability * 100:.2f}%"
    )

    print(
        f"FAKE : {fake_probability * 100:.2f}%"
    )
        # --------------------------------------------------------
    # GENERATE GRAD-CAM FOR FIRST FACE FRAME
    # --------------------------------------------------------

    gradcam_heatmap = generate_gradcam(
        faces_array[0],
        resnet,
        model,
        features
    )

    print(
        f"Grad-CAM heatmap shape: "
        f"{gradcam_heatmap.shape}"
    )

    # --------------------------------------------------------
    # CREATE OUTPUT DIRECTORY
    # --------------------------------------------------------

    gradcam_dir = "multimodal/gradcam_results"

    os.makedirs(
        gradcam_dir,
        exist_ok=True
    )

    # --------------------------------------------------------
    # CREATE GRAD-CAM OVERLAY
    # --------------------------------------------------------

    gradcam_output_path = os.path.join(
        gradcam_dir,
        "gradcam_frame_01.jpg"
    )

    create_gradcam_overlay(
        original_faces_array[0],
        gradcam_heatmap,
        gradcam_output_path
    )

    print(
        f"Grad-CAM saved to: "
        f"{gradcam_output_path}"
    )
    # --------------------------------------------------------
    # RETURN RESULT
    # --------------------------------------------------------

    return {
        "real": real_probability,
        "fake": fake_probability
    }

def generate_gradcam(face_image, resnet_model, lstm_model, feature_sequence):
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
            indices=[[0]],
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

    heatmap = tf.where(
        max_value > 0,
        heatmap / max_value,
        heatmap
    )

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
        map_location=device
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
        "fake": average_spoof
    }


# ============================================================
# LATE FUSION
# ============================================================

def late_fusion(
    visual_prediction,
    audio_prediction=None
):

    # --------------------------------------------------------
    # VISUAL-ONLY MODE
    # --------------------------------------------------------

    if audio_prediction is None:

        final_fake = visual_prediction["fake"]
        final_real = visual_prediction["real"]

        if final_fake >= 0.5:
            final_label = "DEEPFAKE"
        else:
            final_label = "REAL"

        return {
            "real": final_real,
            "fake": final_fake,
            "label": final_label,
            "mode": "VISUAL-ONLY"
        }

    # --------------------------------------------------------
    # MULTIMODAL FUSION
    # --------------------------------------------------------

    # Visual branch weight
    visual_weight = 0.6

    # Audio branch weight
    audio_weight = 0.4

    # Get FAKE probabilities
    visual_fake = visual_prediction["fake"]
    audio_fake = audio_prediction["fake"]

    # Combine probabilities
    final_fake = (
        visual_weight * visual_fake
        +
        audio_weight * audio_fake
    )

    # REAL probability
    final_real = 1.0 - final_fake

    # Final classification
    if final_fake >= 0.5:
        final_label = "DEEPFAKE"
    else:
        final_label = "REAL"

    return {
        "real": final_real,
        "fake": final_fake,
        "label": final_label,
        "mode": "MULTIMODAL"
    }


# ============================================================
# EXTRACT AUDIO FROM VIDEO
# ============================================================

def extract_audio_from_video(video_path):

    audio_path = "multimodal/temp_audio.wav"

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
    if probe_result.returncode != 0 or not probe_result.stdout.strip():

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

    if len(sys.argv) > 1:
        video_path = sys.argv[1]
    else:
        video_path = "test_videos/fake/test19.mp4"
    print("\n========================================")
    print("MULTIMODAL DEEPFAKE DETECTION")
    print("========================================")

    # --------------------------------------------------------
    # AUDIO EXTRACTION / AVAILABILITY CHECK
    # --------------------------------------------------------

    print(
        "\n[1] Checking video for audio..."
    )

    audio_path = extract_audio_from_video(
        video_path
    )

    # --------------------------------------------------------
    # VISUAL DETECTION
    # --------------------------------------------------------

    print(
        "[2] Running visual detection..."
    )

    visual_prediction = detect_visual(
        video_path
    )

    # --------------------------------------------------------
    # AUDIO DETECTION
    # --------------------------------------------------------

    audio_prediction = None

    if audio_path is not None:

        print(
            "[3] Running audio detection..."
        )

        audio_prediction = detect_audio(
            audio_path
        )

    else:

        print(
            "[3] Audio detection skipped "
            "(video has no audio track)."
        )

    # --------------------------------------------------------
    # LATE FUSION / VISUAL-ONLY
    # --------------------------------------------------------

    if audio_prediction is not None:

        print(
            "[4] Performing late fusion..."
        )

    else:

        print(
            "[4] Using visual-only detection..."
        )

    final_prediction = late_fusion(
        visual_prediction,
        audio_prediction
    )

    # ========================================================
    # VISUAL RESULT
    # ========================================================

    print(
        "\n========================================"
    )

    print(
        "VISUAL RESULT"
    )

    print(
        "========================================"
    )

    print(
        f"REAL : "
        f"{visual_prediction['real'] * 100:.2f}%"
    )

    print(
        f"FAKE : "
        f"{visual_prediction['fake'] * 100:.2f}%"
    )

    # ========================================================
    # AUDIO RESULT
    # ========================================================

    print(
        "\n========================================"
    )

    print(
        "AUDIO RESULT"
    )

    print(
        "========================================"
    )

    if audio_prediction is not None:

        print(
            f"REAL : "
            f"{audio_prediction['real'] * 100:.2f}%"
        )

        print(
            f"FAKE : "
            f"{audio_prediction['fake'] * 100:.2f}%"
        )

    else:

        print(
            "Audio: NOT AVAILABLE"
        )

        print(
            "AASIST-L: SKIPPED"
        )

    # ========================================================
    # FINAL RESULT
    # ========================================================

    print(
        "\n========================================"
    )

    if audio_prediction is not None:

        print(
            "FINAL MULTIMODAL RESULT"
        )

    else:

        print(
            "FINAL VISUAL-ONLY RESULT"
        )

    print(
        "========================================"
    )

    print(
        f"REAL : "
        f"{final_prediction['real'] * 100:.2f}%"
    )

    print(
        f"FAKE : "
        f"{final_prediction['fake'] * 100:.2f}%"
    )

    print(
        f"\nFINAL PREDICTION: "
        f"{final_prediction['label']}"
    )

    print(
        f"DETECTION MODE: "
        f"{final_prediction['mode']}"
    )

    print(
        "========================================"
    )

