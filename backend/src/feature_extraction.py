import os
import numpy as np
import cv2
import tensorflow as tf

from tensorflow.keras.applications import ResNet50
from tensorflow.keras.applications.resnet50 import preprocess_input

FACES_PATH = "data/processed/faces"
FEATURES_PATH = "data/processed/features"

os.makedirs(FEATURES_PATH, exist_ok=True)

# --------------------------------------------------
# Check GPU
# --------------------------------------------------
gpus = tf.config.list_physical_devices("GPU")

if gpus:
    print("GPU detected:")
    for gpu in gpus:
        print(gpu)

    # Prevent TensorFlow from taking all VRAM at once
    for gpu in gpus:
        tf.config.experimental.set_memory_growth(gpu, True)
else:
    print("WARNING: No GPU detected. ResNet will run on CPU.")

# --------------------------------------------------
# Load ResNet-50
# --------------------------------------------------
model = ResNet50(
    weights="imagenet",
    include_top=False,
    pooling="avg"
)

print("ResNet-50 loaded successfully.")

# --------------------------------------------------
# Settings
# --------------------------------------------------
BATCH_SIZE = 8
SAVE_EVERY = 500

X = []
y = []
file_count = 0


# --------------------------------------------------
# Save feature chunk
# --------------------------------------------------
def save_chunk(X, y, count):

    X_array = np.array(X, dtype=np.float32)
    y_array = np.array(y, dtype=np.int32)

    np.save(
        os.path.join(FEATURES_PATH, f"X_{count}.npy"),
        X_array
    )

    np.save(
        os.path.join(FEATURES_PATH, f"y_{count}.npy"),
        y_array
    )

    print(
        f"Saved chunk {count}: "
        f"X={X_array.shape}, y={y_array.shape}"
    )


# --------------------------------------------------
# Process one batch
# --------------------------------------------------
def process_batch(images, labels):

    batch = np.array(images, dtype=np.float32)

    batch = preprocess_input(batch)

    features = model.predict(
        batch,
        batch_size=BATCH_SIZE,
        verbose=0
    )

    return features, np.array(labels, dtype=np.int32)


# --------------------------------------------------
# Process dataset
# --------------------------------------------------
def process_dataset():

    global file_count, X, y

    batch_images = []
    batch_labels = []

    # Make processing order deterministic
    datasets = sorted(os.listdir(FACES_PATH))

    for dataset in datasets:

        dataset_path = os.path.join(FACES_PATH, dataset)

        if not os.path.isdir(dataset_path):
            continue

        for label in ["real", "fake"]:

            label_path = os.path.join(dataset_path, label)

            if not os.path.isdir(label_path):
                continue

            label_value = 0 if label == "real" else 1

            video_folders = sorted(os.listdir(label_path))

            for video_folder in video_folders:

                video_path = os.path.join(
                    label_path,
                    video_folder
                )

                if not os.path.isdir(video_path):
                    continue

                for img_file in sorted(os.listdir(video_path)):

                    img_path = os.path.join(
                        video_path,
                        img_file
                    )

                    img = cv2.imread(img_path)

                    if img is None:
                        continue

                    img = cv2.resize(
                        img,
                        (224, 224)
                    )

                    batch_images.append(img)
                    batch_labels.append(label_value)

                    # Process batch
                    if len(batch_images) >= BATCH_SIZE:

                        features, labels = process_batch(
                            batch_images,
                            batch_labels
                        )

                        X.extend(features)
                        y.extend(labels)

                        batch_images = []
                        batch_labels = []

                    # Save every 500 samples
                    if len(X) >= SAVE_EVERY:

                        save_chunk(
                            X,
                            y,
                            file_count
                        )

                        file_count += 1

                        X = []
                        y = []

                print(
                    f"Processed: {video_path}"
                )

    # Process remaining images in batch
    if len(batch_images) > 0:

        features, labels = process_batch(
            batch_images,
            batch_labels
        )

        X.extend(features)
        y.extend(labels)

    # Save remaining features
    if len(X) > 0:

        save_chunk(
            X,
            y,
            file_count
        )

    print("Feature extraction completed!")


if __name__ == "__main__":
    process_dataset()