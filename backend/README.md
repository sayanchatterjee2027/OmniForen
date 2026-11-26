# DeepSentry backend

Original trained checkpoints are preserved. Python 3.11 is recommended. Install FFmpeg and FFprobe on PATH and install requirements in a fresh environment. Keras downloads ImageNet ResNet-50 weights on first visual use; MTCNN requires TensorFlow. The legacy LSTM loader removes only the obsolete time_major=False setting in temporary copies and uses compile=False. The original visual training preprocessing (OpenCV BGR face crops, 224x224, Keras preprocess_input) is retained.

From backend/:

    python -m pip install -r requirements.txt
    python multimodal/run_detection.py audio /path/to/audio.wav
    python multimodal/run_detection.py image /path/to/image.jpg --output-dir /path/to/output
    python multimodal/run_detection.py video /path/to/video.mp4 --output-dir /path/to/output
    python -m uvicorn api:app --host 127.0.0.1 --port 8000

POST multipart field file to /analyze/image, /analyze/video or /analyze/audio. JSON includes real/fake scores, final label, mode and optional Grad-CAM image data URL. GET /health checks checkpoint presence, not inference readiness. Video uses 30 usable face frames; AASIST-L uses 16 kHz audio and the original 60/40 visual/audio fusion. Image classification uses the older single-step LSTM, not a standalone trained ResNet; image accuracy requires evaluation. Grad-CAM uses the first selected face and is optional; failure never fabricates a heatmap. Use unique output directories per CLI run. The API creates request-specific temporary files, caps uploads at 50 MiB after multipart parsing, allows one inference at a time per process and applies a 300-second subprocess timeout. It is for local development; authentication, proxy body limits, rate limits, isolation and deployment configuration remain necessary. Existing frontend has not been connected.

Legacy Streamlit app and original Grad-CAM variant are retained for reference. Training scripts expect datasets locally, not in Git. Checkpoint compatibility was smoke-tested with Keras 3/PyTorch; TensorFlow end-to-end media tests are still required. Dependency ranges are provisional, not a validated lockfile.

AASIST implementation: Copyright (c) 2021-present NAVER Corp., MIT license (as stated in source). Review original licensing and weight redistribution terms before public distribution.

## CPU runtime and verification

The Dockerfile provides a Python 3.11 CPU runtime with FFmpeg, pinned direct inference dependencies, and ImageNet ResNet weights downloaded during the build. Build from repository root using `docker build -t deepsentry-backend backend`. Run locally using `docker run --rm -p 127.0.0.1:8000:8000 -e DEEPSENTRY_API_KEY=YOUR_LOCAL_SECRET deepsentry-backend`. Use a securely generated secret via environment configuration, never commit it. The production container requires authentication for inference; deploy behind HTTPS, proxy body limits, rate limits and isolation. Health reports file presence only. Do not expose the container directly to the internet without those controls. The backend-inference workflow installs the same CPU packages, records resolved dependency versions and exercises all three modalities, fusion and Grad-CAM through the API using generated smoke fixtures. These tests establish pipeline execution, not model accuracy on real-world media. A green run is required before deployment. The existing frontend adapter sends sampled-frame JSON, while the multipart API expects original media; frontend integration is not yet complete.
