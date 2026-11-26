import os
import re
import numpy as np
import cv2
import tensorflow as tf

from tensorflow.keras.applications import ResNet50
from tensorflow.keras.applications.resnet50 import preprocess_input


# ============================================================
# PATHS
# ============================================================

FACES_PATH = "data/processed/faces"
SEQUENCE_PATH = "data/processed/sequences"

os.makedirs(SEQUENCE_PATH, exist_ok=True)


# ============================================================
# SETTINGS
# ============================================================

SEQUENCE_LENGTH = 30
BATCH_SIZE = 8


# ============================================================
# GPU CHECK
# ============================================================

gpus = tf.config.list_physical_devices("GPU")

if gpus:
    print("GPU detected:")
    for gpu in gpus:
        print(gpu)

    for gpu in gpus:
        try:
            tf.config.experimental.set_memory_growth(gpu, True)
        except RuntimeError:
            pass
else:
    print("WARNING: No GPU detected. ResNet-50 will run on CPU.")


# ============================================================
# LOAD RESNET-50
# ============================================================

resnet = ResNet50(
    weights="imagenet",
    include_top=False,
    pooling="avg"
)

print("\nResNet-50 loaded successfully.")
print("Feature dimension: 2048")


# ============================================================
# NUMERICAL FRAME SORTING
# ============================================================

def frame_number(filename):
    match = re.search(r"frame_(\d+)\.jpg", filename)

    if match:
        return int(match.group(1))

    return -1


# ============================================================
# SELECT 30 FRAMES UNIFORMLY
# ============================================================

def select_frames(frame_files):

    frame_files = sorted(
        frame_files,
        key=frame_number
    )

    total_frames = len(frame_files)

    if total_frames < SEQUENCE_LENGTH:
        return None

    indices = np.linspace(
        0,
        total_frames - 1,
        SEQUENCE_LENGTH
    ).astype(int)

    selected = [
        frame_files[i]
        for i in indices
    ]

    return selected


# ============================================================
# EXTRACT RESNET FEATURES
# ============================================================

def extract_features(image_paths):

    images = []

    valid_paths = []

    for path in image_paths:

        img = cv2.imread(path)

        if img is None:
            continue

        img = cv2.resize(
            img,
            (224, 224)
        )

        images.append(img)
        valid_paths.append(path)

    if len(images) != len(image_paths):

        print(
            "WARNING: Some frames could not be read."
        )

    if len(images) == 0:
        return None

    images = np.array(
        images,
        dtype=np.float32
    )

    images = preprocess_input(images)

    features = resnet.predict(
        images,
        batch_size=BATCH_SIZE,
        verbose=0
    )

    return features


# ============================================================
# PROCESS ONE VIDEO FOLDER
# ============================================================

def process_video(video_folder, label):

    frame_files = [
        f
        for f in os.listdir(video_folder)
        if f.lower().endswith(".jpg")
    ]

    frame_files = sorted(
        frame_files,
        key=frame_number
    )

    if len(frame_files) < SEQUENCE_LENGTH:

        return None

    selected_frames = select_frames(
        frame_files
    )

    if selected_frames is None:
        return None

    image_paths = [
        os.path.join(
            video_folder,
            f
        )
        for f in selected_frames
    ]

    features = extract_features(
        image_paths
    )

    if features is None:
        return None

    if features.shape[0] != SEQUENCE_LENGTH:

        print(
            "WARNING: Invalid sequence length:",
            features.shape
        )

        return None

    return features, label


# ============================================================
# MAIN PROCESSING
# ============================================================

def process_dataset():

    X_sequences = []
    y_labels = []

    video_count = 0
    skipped_count = 0

    datasets = [
        "celebdf",
        "faceforensics"
    ]

    for dataset in datasets:

        dataset_path = os.path.join(
            FACES_PATH,
            dataset
        )

        if not os.path.isdir(dataset_path):

            print(
                f"\nWARNING: Dataset not found: "
                f"{dataset_path}"
            )

            continue

        print("\n========================================")
        print("DATASET:", dataset)
        print("========================================")

        for label_name in ["real", "fake"]:

            label_path = os.path.join(
                dataset_path,
                label_name
            )

            if not os.path.isdir(label_path):

                continue

            label = (
                0
                if label_name == "real"
                else 1
            )

            video_folders = [
                folder
                for folder in os.listdir(label_path)
                if os.path.isdir(
                    os.path.join(
                        label_path,
                        folder
                    )
                )
            ]

            video_folders = sorted(
                video_folders
            )

            print(
                f"\n{label_name.upper()} videos:",
                len(video_folders)
            )

            for video_folder_name in video_folders:

                video_folder = os.path.join(
                    label_path,
                    video_folder_name
                )

                result = process_video(
                    video_folder,
                    label
                )

                if result is None:

                    skipped_count += 1

                    continue

                features, video_label = result

                X_sequences.append(
                    features
                )

                y_labels.append(
                    video_label
                )

                video_count += 1

                if video_count % 50 == 0:

                    print(
                        f"Processed videos: "
                        f"{video_count}"
                    )

    # ========================================================
    # CONVERT TO NUMPY
    # ========================================================

    X = np.array(
        X_sequences,
        dtype=np.float32
    )

    y = np.array(
        y_labels,
        dtype=np.int32
    )

    print("\n========================================")
    print("SEQUENCE DATASET COMPLETE")
    print("========================================")

    print(
        "Total videos processed:",
        video_count
    )

    print(
        "Total videos skipped:",
        skipped_count
    )

    print(
        "X shape:",
        X.shape
    )

    print(
        "y shape:",
        y.shape
    )

    print(
        "Label distribution:",
        np.bincount(y)
    )

    # ========================================================
    # SAVE
    # ========================================================

    np.save(
        os.path.join(
            SEQUENCE_PATH,
            "X_sequences.npy"
        ),
        X
    )

    np.save(
        os.path.join(
            SEQUENCE_PATH,
            "y_sequences.npy"
        ),
        y
    )

    print("\nSaved:")
    print(
        os.path.join(
            SEQUENCE_PATH,
            "X_sequences.npy"
        )
    )

    print(
        os.path.join(
            SEQUENCE_PATH,
            "y_sequences.npy"
        )
    )


# ============================================================
# RUN
# ============================================================

if __name__ == "__main__":

    process_dataset()