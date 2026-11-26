
# import cv2
# import numpy as np
# from tensorflow.keras.models import load_model
# from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
# from mtcnn import MTCNN

# # Load trained model
# model = load_model("models/model.h5")

# # Load ResNet
# resnet = ResNet50(weights="imagenet", include_top=False, pooling="avg")

# # Face detector
# detector = MTCNN()


# # Video path
# video_path = "test_videos/fake/test5.mp4"



# cap = cv2.VideoCapture(video_path)

# features_list = []
# frame_count = 0

# while True:
#     ret, frame = cap.read()
#     if not ret:
#         break

#     # Take every 10th frame
#     if frame_count % 10 == 0:

#         # Convert to RGB
#         rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

#         results = detector.detect_faces(rgb)

#         if len(results) > 0:
#             # Select largest face
#             largest = max(results, key=lambda x: x['box'][2] * x['box'][3])
#             x, y, w, h = largest['box']
#             x, y = max(0, x), max(0, y)

#             face = frame[y:y+h, x:x+w]

#             if face.size == 0:
#                 continue

#             face = cv2.resize(face, (224, 224))
#             face = preprocess_input(face)
#             face = np.expand_dims(face, axis=0)

#             features = resnet.predict(face, verbose=0)
#             features_list.append(features.flatten())

#     frame_count += 1

# cap.release()


# # Prediction


# if len(features_list) == 0:
#     print("No face detected ")
# else:
#     X_test = np.array(features_list)
#     X_test = X_test.reshape((X_test.shape[0], 1, X_test.shape[1]))

#     predictions = model.predict(X_test)

#     # Average prediction
#     avg_pred = np.mean(predictions, axis=0)

#     real_conf = avg_pred[0]
#     fake_conf = avg_pred[1]

#     if fake_conf > real_conf:
#         print(f" FAKE ({fake_conf*100:.2f}% confidence)")
#     else:
#         print(f" REAL ({real_conf*100:.2f}% confidence)")

# ================================================================


# import cv2
# import numpy as np
# from tensorflow.keras.models import load_model
# from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
# from mtcnn import MTCNN


# # ============================================================
# # LOAD MODEL
# # ============================================================

# model = load_model("models/model.h5")

# print("Trained model loaded successfully.")


# # ============================================================
# # LOAD RESNET-50
# # ============================================================

# resnet = ResNet50(
#     weights="imagenet",
#     include_top=False,
#     pooling="avg"
# )

# print("ResNet-50 loaded successfully.")


# # ============================================================
# # FACE DETECTOR
# # ============================================================

# detector = MTCNN()

# print("MTCNN loaded successfully.")


# # ============================================================
# # VIDEO PATH
# # ============================================================

# #video_path = "test_videos/fake/test7.mp4"
# video_path = "test_videos/real/test4.mp4"

# # ============================================================
# # OPEN VIDEO
# # ============================================================

# cap = cv2.VideoCapture(video_path)

# if not cap.isOpened():
#     print("\nERROR: Could not open video.")
#     print("Video path:", video_path)
#     exit()


# # ============================================================
# # VIDEO INFORMATION
# # ============================================================

# total_video_frames = int(
#     cap.get(cv2.CAP_PROP_FRAME_COUNT)
# )

# fps = cap.get(
#     cv2.CAP_PROP_FPS
# )

# duration = (
#     total_video_frames / fps
#     if fps > 0
#     else 0
# )

# print("\n================================================")
# print("VIDEO INFORMATION")
# print("================================================")

# print("Video:", video_path)
# print("Total frames:", total_video_frames)
# print(f"FPS: {fps:.2f}")
# print(f"Duration: {duration:.2f} seconds")


# # ============================================================
# # PROCESS VIDEO
# # ============================================================

# features_list = []

# frame_count = 0
# sampled_frames = 0
# faces_detected = 0


# while True:

#     ret, frame = cap.read()

#     if not ret:
#         break


#     # --------------------------------------------------------
#     # TAKE EVERY 10TH FRAME
#     # --------------------------------------------------------

#     if frame_count % 10 == 0:

#         sampled_frames += 1

#         # Convert BGR → RGB
#         rgb = cv2.cvtColor(
#             frame,
#             cv2.COLOR_BGR2RGB
#         )

#         # Detect faces
#         results = detector.detect_faces(rgb)

#         if len(results) > 0:

#             faces_detected += 1

#             # Select largest face
#             largest = max(
#                 results,
#                 key=lambda x: x["box"][2] * x["box"][3]
#             )

#             x, y, w, h = largest["box"]

#             # Prevent negative coordinates
#             x = max(0, x)
#             y = max(0, y)

#             # Crop face
#             face = frame[
#                 y:y+h,
#                 x:x+w
#             ]

#             if face.size == 0:
#                 frame_count += 1
#                 continue

#             # Resize for ResNet-50
#             face = cv2.resize(
#                 face,
#                 (224, 224)
#             )

#             # ResNet preprocessing
#             face = preprocess_input(face)

#             # Add batch dimension
#             face = np.expand_dims(
#                 face,
#                 axis=0
#             )

#             # Extract 2048-dimensional features
#             features = resnet.predict(
#                 face,
#                 verbose=0
#             )

#             features_list.append(
#                 features.flatten()
#             )

#     frame_count += 1


# cap.release()


# # ============================================================
# # PROCESSING STATISTICS
# # ============================================================

# print("\n================================================")
# print("PROCESSING INFORMATION")
# print("================================================")

# print("Total frames read:", frame_count)
# print("Frames sampled:", sampled_frames)
# print("Faces detected:", faces_detected)
# print("Features extracted:", len(features_list))


# # ============================================================
# # PREDICTION
# # ============================================================

# if len(features_list) == 0:

#     print("\nERROR: No face detected.")
#     print("The video cannot be classified.")

# else:

#     X_test = np.array(
#         features_list,
#         dtype=np.float32
#     )

#     # Reshape for LSTM
#     X_test = X_test.reshape(
#         (
#             X_test.shape[0],
#             1,
#             X_test.shape[1]
#         )
#     )

#     print("\nTest feature shape:", X_test.shape)

#     # Predict
#     predictions = model.predict(
#         X_test,
#         verbose=0
#     )

#     # --------------------------------------------------------
#     # AVERAGE FRAME PREDICTIONS
#     # --------------------------------------------------------

#     avg_pred = np.mean(
#         predictions,
#         axis=0
#     )

#     real_conf = float(
#         avg_pred[0]
#     )

#     fake_conf = float(
#         avg_pred[1]
#     )


#     # ========================================================
#     # FINAL RESULT
#     # ========================================================

#     print("\n================================================")
#     print("PREDICTION RESULT")
#     print("================================================")

#     print(
#         f"Average REAL probability : "
#         f"{real_conf * 100:.2f}%"
#     )

#     print(
#         f"Average FAKE probability : "
#         f"{fake_conf * 100:.2f}%"
#     )


#     if fake_conf > real_conf:

#         print(
#             f"\nFINAL RESULT: FAKE "
#             f"({fake_conf * 100:.2f}% confidence)"
#         )

#     else:

#         print(
#             f"\nFINAL RESULT: REAL "
#             f"({real_conf * 100:.2f}% confidence)"
#         )


#     print("\n================================================")

import cv2
import numpy as np

from tensorflow.keras.models import load_model
from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
from mtcnn import MTCNN


# ============================================================
# SETTINGS
# ============================================================

SEQUENCE_LENGTH = 30

MODEL_PATH = "models/temporal_lstm_model.h5"


VIDEO_PATH = "test_videos/fake/test2.mp4"
#VIDEO_PATH = "test_videos/real/test4.mp4"

# ============================================================
# LOAD TRAINED TEMPORAL LSTM MODEL
# ============================================================

model = load_model(MODEL_PATH)

print("\nTrained temporal LSTM model loaded successfully.")


# ============================================================
# LOAD RESNET-50
# ============================================================

resnet = ResNet50(
    weights="imagenet",
    include_top=False,
    pooling="avg"
)

print("ResNet-50 loaded successfully.")


# ============================================================
# LOAD MTCNN
# ============================================================

detector = MTCNN()

print("MTCNN loaded successfully.")


# ============================================================
# OPEN VIDEO
# ============================================================

cap = cv2.VideoCapture(VIDEO_PATH)

if not cap.isOpened():

    print("\nERROR: Could not open video.")
    print("Video path:", VIDEO_PATH)
    exit()


# ============================================================
# VIDEO INFORMATION
# ============================================================

total_video_frames = int(
    cap.get(cv2.CAP_PROP_FRAME_COUNT)
)

fps = cap.get(cv2.CAP_PROP_FPS)

duration = (
    total_video_frames / fps
    if fps > 0
    else 0
)


print("\n================================================")
print("VIDEO INFORMATION")
print("================================================")

print("Video:", VIDEO_PATH)
print("Total frames:", total_video_frames)
print(f"FPS: {fps:.2f}")
print(f"Duration: {duration:.2f} seconds")


# ============================================================
# CHECK VIDEO LENGTH
# ============================================================

if total_video_frames < SEQUENCE_LENGTH:

    print(
        f"\nERROR: Video contains only "
        f"{total_video_frames} frames."
    )

    print(
        f"At least {SEQUENCE_LENGTH} frames are required."
    )

    cap.release()
    exit()


# ============================================================
# SELECT 30 FRAMES UNIFORMLY ACROSS THE VIDEO
# ============================================================

frame_indices = np.linspace(
    0,
    total_video_frames - 1,
    SEQUENCE_LENGTH
).astype(int)


print("\n================================================")
print("FRAME SELECTION")
print("================================================")

print("Required frames:", SEQUENCE_LENGTH)

print(
    "Selected frame indices:",
    frame_indices
)


# ============================================================
# COLLECT FACE IMAGES
# ============================================================

face_images = []

frames_read = 0
faces_detected = 0
failed_faces = 0


for frame_index in frame_indices:

    # Move directly to required frame
    cap.set(
        cv2.CAP_PROP_POS_FRAMES,
        int(frame_index)
    )

    ret, frame = cap.read()

    frames_read += 1

    if not ret:

        print(
            f"WARNING: Could not read frame "
            f"{frame_index}"
        )

        failed_faces += 1
        continue


    # --------------------------------------------------------
    # BGR → RGB
    # --------------------------------------------------------

    rgb = cv2.cvtColor(
        frame,
        cv2.COLOR_BGR2RGB
    )


    # --------------------------------------------------------
    # MTCNN FACE DETECTION
    # --------------------------------------------------------

    results = detector.detect_faces(rgb)


    if len(results) == 0:

        print(
            f"WARNING: No face detected "
            f"at frame {frame_index}"
        )

        failed_faces += 1
        continue


    faces_detected += 1


    # --------------------------------------------------------
    # SELECT LARGEST FACE
    # --------------------------------------------------------

    largest = max(
        results,
        key=lambda x:
        max(0, x["box"][2]) *
        max(0, x["box"][3])
    )


    x, y, w, h = largest["box"]


    # --------------------------------------------------------
    # FIX NEGATIVE COORDINATES
    # --------------------------------------------------------

    x = max(0, x)
    y = max(0, y)

    x2 = min(
        frame.shape[1],
        x + max(0, w)
    )

    y2 = min(
        frame.shape[0],
        y + max(0, h)
    )


    # --------------------------------------------------------
    # CROP FACE
    # --------------------------------------------------------

    face = frame[
        y:y2,
        x:x2
    ]


    if face.size == 0:

        print(
            f"WARNING: Invalid face crop "
            f"at frame {frame_index}"
        )

        failed_faces += 1
        continue


    # --------------------------------------------------------
    # RESIZE TO 224 × 224
    # --------------------------------------------------------

    face = cv2.resize(
        face,
        (224, 224)
    )


    # --------------------------------------------------------
    # STORE FACE
    # --------------------------------------------------------

    face_images.append(face)


cap.release()


# ============================================================
# PROCESSING INFORMATION
# ============================================================

print("\n================================================")
print("PROCESSING INFORMATION")
print("================================================")

print("Frames requested:", SEQUENCE_LENGTH)
print("Frames successfully read:", frames_read)
print("Faces detected:", faces_detected)
print("Failed frames/faces:", failed_faces)
print("Usable face frames:", len(face_images))


# ============================================================
# CHECK NUMBER OF USABLE FACES
# ============================================================

if len(face_images) < SEQUENCE_LENGTH:

    print(
        f"\nERROR: Only {len(face_images)} usable "
        f"face frames were found."
    )

    print(
        f"Exactly {SEQUENCE_LENGTH} usable face frames "
        f"are required for this test."
    )

    print(
        "The video cannot be classified."
    )

    exit()


# ============================================================
# SAFETY CHECK
# ============================================================

if len(face_images) > SEQUENCE_LENGTH:

    face_images = face_images[:SEQUENCE_LENGTH]


# ============================================================
# CONVERT TO NUMPY ARRAY
# ============================================================

faces_array = np.array(
    face_images,
    dtype=np.float32
)


print("\nFace image shape:")
print(faces_array.shape)


# ============================================================
# RESNET-50 PREPROCESSING
# ============================================================

faces_array = preprocess_input(
    faces_array
)


# ============================================================
# RESNET-50 FEATURE EXTRACTION
# ============================================================

features = resnet.predict(
    faces_array,
    batch_size=8,
    verbose=0
)


print("\n================================================")
print("FEATURE INFORMATION")
print("================================================")

print(
    "ResNet feature shape:",
    features.shape
)


# ============================================================
# VERIFY FEATURE SHAPE
# ============================================================

if features.shape != (SEQUENCE_LENGTH, 2048):

    print(
        "\nERROR: Incorrect ResNet feature shape."
    )

    print(
        "Expected:",
        (SEQUENCE_LENGTH, 2048)
    )

    print(
        "Received:",
        features.shape
    )

    exit()


# ============================================================
# CREATE LSTM INPUT
# ============================================================

X_test = np.expand_dims(
    features,
    axis=0
)


print("\n================================================")
print("LSTM INPUT")
print("================================================")

print(
    "LSTM input shape:",
    X_test.shape
)


# ============================================================
# VERIFY LSTM INPUT
# ============================================================

if X_test.shape != (1, SEQUENCE_LENGTH, 2048):

    print(
        "\nERROR: Incorrect LSTM input shape."
    )

    print(
        "Expected:",
        (1, SEQUENCE_LENGTH, 2048)
    )

    print(
        "Received:",
        X_test.shape
    )

    exit()


# ============================================================
# PREDICTION
# ============================================================

prediction = model.predict(
    X_test,
    verbose=0
)


# ============================================================
# GET PROBABILITIES
# ============================================================

real_conf = float(
    prediction[0][0]
)

fake_conf = float(
    prediction[0][1]
)


# ============================================================
# FINAL RESULT
# ============================================================

print("\n================================================")
print("PREDICTION RESULT")
print("================================================")

print(
    f"REAL probability : "
    f"{real_conf * 100:.2f}%"
)

print(
    f"FAKE probability : "
    f"{fake_conf * 100:.2f}%"
)


if fake_conf > real_conf:

    print(
        f"\nFINAL RESULT: FAKE "
        f"({fake_conf * 100:.2f}% confidence)"
    )

else:

    print(
        f"\nFINAL RESULT: REAL "
        f"({real_conf * 100:.2f}% confidence)"
    )


print("\n================================================")