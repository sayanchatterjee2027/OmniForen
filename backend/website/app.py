import streamlit as st
import subprocess
import os
import json
import tempfile


# ============================================================
# PROJECT PATHS
# ============================================================

PROJECT_ROOT = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

MULTIMODAL_PYTHON = os.path.join(
    PROJECT_ROOT,
    "multimodal_venv",
    "Scripts",
    "python.exe"
)

RUNNER_SCRIPT = os.path.join(
    PROJECT_ROOT,
    "multimodal",
    "run_detection.py"
)


# ============================================================
# PAGE CONFIGURATION
# ============================================================

st.set_page_config(
    page_title="Deepfake Detection System",
    page_icon="🛡️",
    layout="wide"
)


# ============================================================
# CUSTOM CSS
# ============================================================

st.markdown("""
<style>

.main-title {
    text-align: center;
    font-size: 42px;
    font-weight: 700;
    margin-bottom: 5px;
}

.subtitle {
    text-align: center;
    font-size: 18px;
    margin-bottom: 30px;
}

.result-real {
    padding: 20px;
    border-radius: 12px;
    text-align: center;
    font-size: 30px;
    font-weight: 700;
    border: 2px solid #2e7d32;
}

.result-fake {
    padding: 20px;
    border-radius: 12px;
    text-align: center;
    font-size: 30px;
    font-weight: 700;
    border: 2px solid #c62828;
}

.info-box {
    padding: 15px;
    border-radius: 10px;
    border: 1px solid #cccccc;
    margin-bottom: 15px;
}

</style>
""", unsafe_allow_html=True)


# ============================================================
# HEADER
# ============================================================

st.markdown(
    #'<div class="main-title">🛡️ Deepfake Detection System</div>',
    '<div class="main-title">🛡️OMNIFOREN</div>',

    unsafe_allow_html=True
)

st.markdown(
    '<div class="subtitle">'
    'Deep Learning-Based Audio and Multimodal Video Deepfake Detection'
    '</div>',
    unsafe_allow_html=True
)


# ============================================================
# CHECK BACKEND
# ============================================================

if not os.path.exists(MULTIMODAL_PYTHON):
    st.error(
        "multimodal_venv Python was not found.\n\n"
        f"Expected location:\n{MULTIMODAL_PYTHON}"
    )
    st.stop()

if not os.path.exists(RUNNER_SCRIPT):
    st.error(
        "run_detection.py was not found.\n\n"
        f"Expected location:\n{RUNNER_SCRIPT}"
    )
    st.stop()


# ============================================================
# TABS
# ============================================================

video_tab, audio_tab = st.tabs(
    ["🎬 Multimodal Video Detection", "🎧 Audio Detection"]
)


# ============================================================
# VIDEO DETECTION
# ============================================================

with video_tab:

    st.header("🎬 Multimodal Video Detection")

    st.write(
        "Upload a video to analyze both its visual content and audio. "
        "The system combines ResNet-50 + LSTM visual analysis with "
        "AASIST-L audio analysis."
    )

    video_file = st.file_uploader(
        "Upload Video",
        type=["mp4", "avi", "mov", "mkv", "webm"],
        key="video_uploader"
    )

    if video_file is not None:

        st.success(f"Selected file: {video_file.name}")

        st.video(video_file)

        if st.button(
            "🔍 Detect Deepfake",
            key="video_detect_button",
            use_container_width=True
        ):

            temp_video_path = None

            try:

                # Save uploaded video
                suffix = os.path.splitext(
                    video_file.name
                )[1]

                with tempfile.NamedTemporaryFile(
                    delete=False,
                    suffix=suffix
                ) as temp_video:

                    temp_video.write(
                        video_file.getbuffer()
                    )

                    temp_video_path = temp_video.name

                # Run model backend
                with st.spinner(
                    "Analyzing video... This may take some time."
                ):

                    process = subprocess.run(
                        [
                            MULTIMODAL_PYTHON,
                            RUNNER_SCRIPT,
                            "video",
                            temp_video_path
                        ],
                        cwd=PROJECT_ROOT,
                        capture_output=True,
                        text=True
                    )

                # Check backend error
                if process.returncode != 0:

                    st.error(
                        "Detection failed."
                    )

                    with st.expander("Backend Error"):
                        st.code(process.stderr)

                else:

                    try:

                        result = json.loads(
                            process.stdout.strip()
                        )

                    except json.JSONDecodeError:

                        st.error(
                            "Could not read the detection result."
                        )

                        with st.expander(
                            "Backend Output"
                        ):
                            st.code(
                                process.stdout
                            )

                        result = None

                    if result:

                        if "error" in result:

                            st.error(
                                result["error"]
                            )

                        else:

                            visual = result.get(
                                "visual",
                                {}
                            )

                            audio = result.get(
                                "audio"
                            )

                            final = result.get(
                                "final",
                                {}
                            )

                            mode = result.get(
                                "mode",
                                "UNKNOWN"
                            )

                            # -------------------------
                            # FINAL RESULT
                            # -------------------------

                            st.subheader(
                                "Final Detection Result"
                            )

                            label = final.get(
                                "label",
                                "UNKNOWN"
                            )

                            final_fake = final.get(
                                "fake",
                                0
                            )

                            final_real = final.get(
                                "real",
                                0
                            )

                            if label == "REAL":

                                st.markdown(
                                    f'<div class="result-real">'
                                    f'✅ REAL VIDEO'
                                    f'</div>',
                                    unsafe_allow_html=True
                                )

                            else:

                                st.markdown(
                                    f'<div class="result-fake">'
                                    f'⚠️ DEEPFAKE DETECTED'
                                    f'</div>',
                                    unsafe_allow_html=True
                                )

                            st.write("")

                            # -------------------------
                            # FINAL PROBABILITIES
                            # -------------------------

                            col1, col2, col3 = st.columns(3)

                            with col1:
                                st.metric(
                                    "Final REAL",
                                    f"{final_real * 100:.2f}%"
                                )

                            with col2:
                                st.metric(
                                    "Final FAKE",
                                    f"{final_fake * 100:.2f}%"
                                )

                            with col3:
                                st.metric(
                                    "Detection Mode",
                                    mode
                                )

                            st.divider()

                            # -------------------------
                            # VISUAL RESULT
                            # -------------------------

                            st.subheader(
                                "👁️ Visual Analysis"
                            )

                            visual_real = visual.get(
                                "real",
                                0
                            )

                            visual_fake = visual.get(
                                "fake",
                                0
                            )

                            col1, col2 = st.columns(2)

                            with col1:
                                st.metric(
                                    "Visual REAL",
                                    f"{visual_real * 100:.2f}%"
                                )

                            with col2:
                                st.metric(
                                    "Visual FAKE",
                                    f"{visual_fake * 100:.2f}%"
                                )

                            st.progress(
                                min(
                                    max(
                                        visual_fake,
                                        0.0
                                    ),
                                    1.0
                                ),
                                text=(
                                    f"Visual FAKE probability: "
                                    f"{visual_fake * 100:.2f}%"
                                )
                            )

                            # -------------------------
                            # GRAD-CAM EXPLAINABILITY
                            # -------------------------

                            gradcam_path = result.get("gradcam")

                            if gradcam_path and os.path.exists(gradcam_path):

                                st.divider()

                                st.subheader(
                                    "🔥 Grad-CAM Visual Explanation"
                                )

                                st.write(
                                    "The Grad-CAM heatmap highlights the facial regions "
                                    "that contributed most to the visual deepfake prediction."
                                )

                                st.image(
                                    gradcam_path,
                                    caption="Grad-CAM Heatmap — Visual Model Explanation",
                                    use_container_width=True
                                )

                            else:

                                st.info(
                                    "Grad-CAM visualization is not available for this detection."
                                )

                            # -------------------------
                            # AUDIO RESULT
                            # -------------------------

                            if audio is not None:

                                st.divider()

                                st.subheader(
                                    "🎧 Audio Analysis"
                                )

                                audio_real = audio.get(
                                    "real",
                                    0
                                )

                                audio_fake = audio.get(
                                    "fake",
                                    0
                                )

                                col1, col2 = st.columns(2)

                                with col1:
                                    st.metric(
                                        "Audio REAL",
                                        f"{audio_real * 100:.2f}%"
                                    )

                                with col2:
                                    st.metric(
                                        "Audio FAKE",
                                        f"{audio_fake * 100:.2f}%"
                                    )

                                st.progress(
                                    min(
                                        max(
                                            audio_fake,
                                            0.0
                                        ),
                                        1.0
                                    ),
                                    text=(
                                        f"Audio FAKE probability: "
                                        f"{audio_fake * 100:.2f}%"
                                    )
                                )

                            else:

                                st.warning(
                                    "No audio stream detected. "
                                    "Visual-only detection was used."
                                )

            except Exception as e:

                st.error(
                    f"Unexpected error: {str(e)}"
                )

            finally:

                if (
                    temp_video_path
                    and os.path.exists(temp_video_path)
                ):
                    try:
                        os.remove(temp_video_path)
                    except:
                        pass


# ============================================================
# AUDIO DETECTION
# ============================================================

with audio_tab:

    st.header("🎧 Audio Deepfake Detection")

    st.write(
        "Upload an audio file and analyze it using the "
        "AASIST-L audio deepfake detection model."
    )

    audio_file = st.file_uploader(
        "Upload Audio",
        type=[
            "wav",
            "mp3",
            "m4a",
            "flac",
            "ogg",
            "aac"
        ],
        key="audio_uploader"
    )

    if audio_file is not None:

        st.success(
            f"Selected file: {audio_file.name}"
        )

        st.audio(
            audio_file
        )

        if st.button(
            "🔍 Detect Audio Deepfake",
            key="audio_detect_button",
            use_container_width=True
        ):

            temp_audio_path = None

            try:

                suffix = os.path.splitext(
                    audio_file.name
                )[1]

                with tempfile.NamedTemporaryFile(
                    delete=False,
                    suffix=suffix
                ) as temp_audio:

                    temp_audio.write(
                        audio_file.getbuffer()
                    )

                    temp_audio_path = temp_audio.name

                with st.spinner(
                    "Analyzing audio..."
                ):

                    process = subprocess.run(
                        [
                            MULTIMODAL_PYTHON,
                            RUNNER_SCRIPT,
                            "audio",
                            temp_audio_path
                        ],
                        cwd=PROJECT_ROOT,
                        capture_output=True,
                        text=True
                    )

                if process.returncode != 0:

                    st.error(
                        "Audio detection failed."
                    )

                    with st.expander(
                        "Backend Error"
                    ):
                        st.code(
                            process.stderr
                        )

                else:

                    try:

                        result = json.loads(
                            process.stdout.strip()
                        )

                    except json.JSONDecodeError:

                        st.error(
                            "Could not read the audio detection result."
                        )

                        with st.expander(
                            "Backend Output"
                        ):
                            st.code(
                                process.stdout
                            )

                        result = None

                    if result:

                        if "error" in result:

                            st.error(
                                result["error"]
                            )

                        else:

                            audio = result.get(
                                "audio",
                                {}
                            )

                            audio_real = audio.get(
                                "real",
                                0
                            )

                            audio_fake = audio.get(
                                "fake",
                                0
                            )

                            # -------------------------
                            # RESULT
                            # -------------------------

                            if audio_fake >= 0.5:

                                st.markdown(
                                    '<div class="result-fake">'
                                    '⚠️ FAKE / SPOOF AUDIO'
                                    '</div>',
                                    unsafe_allow_html=True
                                )

                            else:

                                st.markdown(
                                    '<div class="result-real">'
                                    '✅ REAL / BONAFIDE AUDIO'
                                    '</div>',
                                    unsafe_allow_html=True
                                )

                            st.write("")

                            col1, col2 = st.columns(2)

                            with col1:
                                st.metric(
                                    "REAL / BONAFIDE",
                                    f"{audio_real * 100:.2f}%"
                                )

                            with col2:
                                st.metric(
                                    "FAKE / SPOOF",
                                    f"{audio_fake * 100:.2f}%"
                                )

                            st.progress(
                                min(
                                    max(
                                        audio_fake,
                                        0.0
                                    ),
                                    1.0
                                ),
                                text=(
                                    f"FAKE probability: "
                                    f"{audio_fake * 100:.2f}%"
                                )
                            )

            except Exception as e:

                st.error(
                    f"Unexpected error: {str(e)}"
                )

            finally:

                if (
                    temp_audio_path
                    and os.path.exists(temp_audio_path)
                ):
                    try:
                        os.remove(temp_audio_path)
                    except:
                        pass


# ============================================================
# FOOTER
# ============================================================

st.divider()

st.caption(
    "Deepfake Detection System | "
    "ResNet-50 + LSTM + AASIST-L"
)