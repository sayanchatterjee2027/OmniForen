import os
os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
import cv2
from mtcnn import MTCNN

# Paths
FRAMES_PATH = "data/processed/frames"
FACES_PATH = "data/processed/faces"

# Initialize MTCNN
detector = MTCNN()


def extract_faces_from_frame(frame_path, output_folder):
    img = cv2.imread(frame_path)

    if img is None:
        return

    # Convert BGR → RGB
    img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

    results = detector.detect_faces(img_rgb)

    if len(results) == 0:
        return

    # 🔥 Select largest face
    largest_face = max(results, key=lambda x: x['box'][2] * x['box'][3])

    x, y, w, h = largest_face['box']

    # Fix negative values
    x, y = max(0, x), max(0, y)

    face = img[y:y+h, x:x+w]

    if face.size == 0:
        return

    face_filename = os.path.join(output_folder, f"{os.path.basename(frame_path)}")
    cv2.imwrite(face_filename, face)


def process_dataset():
    for dataset in os.listdir(FRAMES_PATH):
        dataset_path = os.path.join(FRAMES_PATH, dataset)

        for label in ["real", "fake"]:
            label_path = os.path.join(dataset_path, label)

            for video_folder in os.listdir(label_path):
                video_path = os.path.join(label_path, video_folder)

                output_folder = os.path.join(FACES_PATH, dataset, label, video_folder)
                os.makedirs(output_folder, exist_ok=True)

                for frame_file in os.listdir(video_path):
                    frame_path = os.path.join(video_path, frame_file)
                    extract_faces_from_frame(frame_path, output_folder)

                print(f"Processed (Largest Face): {video_path}")

    print("Face extraction (largest face) completed!")


if __name__ == "__main__":
    process_dataset()