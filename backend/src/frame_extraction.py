import os
import cv2

# Paths
RAW_DATA_PATH = "data/raw"
PROCESSED_PATH = "data/processed/frames"

# Frame skip
FRAME_SKIP = 10

def extract_frames_from_video(video_path, output_folder):
    cap = cv2.VideoCapture(video_path)
    frame_count = 0
    saved_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        if frame_count % FRAME_SKIP == 0:
            frame_filename = os.path.join(output_folder, f"frame_{saved_count}.jpg")
            cv2.imwrite(frame_filename, frame)
            saved_count += 1

        frame_count += 1

    cap.release()


def process_dataset():
    for dataset in os.listdir(RAW_DATA_PATH):
        dataset_path = os.path.join(RAW_DATA_PATH, dataset)

        for label in ["real", "fake"]:
            label_path = os.path.join(dataset_path, label)

            for video_file in os.listdir(label_path):
                video_path = os.path.join(label_path, video_file)

                # Create output folder
                video_name = os.path.splitext(video_file)[0]
                output_folder = os.path.join(PROCESSED_PATH, dataset, label, video_name)
                os.makedirs(output_folder, exist_ok=True)

                print(f"Processing: {video_path}")
                extract_frames_from_video(video_path, output_folder)

    print("Frame extraction completed!")


if __name__ == "__main__":
    process_dataset()