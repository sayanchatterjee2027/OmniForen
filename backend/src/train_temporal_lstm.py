import os
import numpy as np
import tensorflow as tf

from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import LSTM, Dense, Dropout
from tensorflow.keras.callbacks import (
    EarlyStopping,
    ReduceLROnPlateau,
    ModelCheckpoint
)
from tensorflow.keras.utils import to_categorical

from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    ConfusionMatrixDisplay
)

import matplotlib.pyplot as plt


# ============================================================
# PATHS
# ============================================================

DATA_PATH = "data/processed/sequences"

MODEL_PATH = "models/temporal_lstm_model.h5"

RESULTS_PATH = "results/temporal_lstm"

SPLIT_PATH = "data/processed/sequences/splits"

os.makedirs("models", exist_ok=True)
os.makedirs(RESULTS_PATH, exist_ok=True)
os.makedirs(SPLIT_PATH, exist_ok=True)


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
            tf.config.experimental.set_memory_growth(
                gpu,
                True
            )
        except RuntimeError:
            pass

else:

    print(
        "WARNING: No GPU detected."
    )


# ============================================================
# LOAD DATA
# ============================================================

X = np.load(
    os.path.join(
        DATA_PATH,
        "X_sequences.npy"
    )
)

y = np.load(
    os.path.join(
        DATA_PATH,
        "y_sequences.npy"
    )
)


print("\n========================================")
print("DATASET INFORMATION")
print("========================================")

print("X shape:", X.shape)
print("y shape:", y.shape)

print(
    "Label distribution:",
    np.bincount(y)
)


# ============================================================
# VALIDATE DATA
# ============================================================

if X.ndim != 3:

    raise ValueError(
        f"Expected X to have 3 dimensions, "
        f"but got {X.shape}"
    )


if X.shape[1] != 30:

    raise ValueError(
        f"Expected sequence length 30, "
        f"but got {X.shape[1]}"
    )


if X.shape[2] != 2048:

    raise ValueError(
        f"Expected 2048 features, "
        f"but got {X.shape[2]}"
    )


if len(X) != len(y):

    raise ValueError(
        "X and y have different numbers of samples."
    )


# ============================================================
# VIDEO-LEVEL TRAIN / VALIDATION / TEST SPLIT
# ============================================================

indices = np.arange(
    len(X)
)


# First split:
# 70% train
# 30% temporary

train_idx, temp_idx = train_test_split(
    indices,
    test_size=0.30,
    random_state=42,
    stratify=y
)


# Second split:
# 15% validation
# 15% test

val_idx, test_idx = train_test_split(
    temp_idx,
    test_size=0.50,
    random_state=42,
    stratify=y[temp_idx]
)


print("\n========================================")
print("VIDEO-LEVEL SPLIT")
print("========================================")

print(
    "Training videos:",
    len(train_idx)
)

print(
    "Validation videos:",
    len(val_idx)
)

print(
    "Test videos:",
    len(test_idx)
)


print("\nTraining labels:")
print(
    np.bincount(
        y[train_idx]
    )
)


print("\nValidation labels:")
print(
    np.bincount(
        y[val_idx]
    )
)


print("\nTest labels:")
print(
    np.bincount(
        y[test_idx]
    )
)


# ============================================================
# SAVE SPLIT INDICES
# ============================================================

np.save(
    os.path.join(
        SPLIT_PATH,
        "train_indices.npy"
    ),
    train_idx
)

np.save(
    os.path.join(
        SPLIT_PATH,
        "val_indices.npy"
    ),
    val_idx
)

np.save(
    os.path.join(
        SPLIT_PATH,
        "test_indices.npy"
    ),
    test_idx
)

print(
    "\nSplit indices saved."
)


# ============================================================
# CREATE DATASETS
# ============================================================

X_train = X[train_idx]
X_val = X[val_idx]
X_test = X[test_idx]

y_train = y[train_idx]
y_val = y[val_idx]
y_test = y[test_idx]


# ============================================================
# ONE-HOT ENCODE LABELS
# ============================================================

y_train_cat = to_categorical(
    y_train,
    num_classes=2
)

y_val_cat = to_categorical(
    y_val,
    num_classes=2
)

y_test_cat = to_categorical(
    y_test,
    num_classes=2
)


print("\n========================================")
print("TRAINING DATA")
print("========================================")

print(
    "X_train:",
    X_train.shape
)

print(
    "X_val:",
    X_val.shape
)

print(
    "X_test:",
    X_test.shape
)


# ============================================================
# BUILD TRUE TEMPORAL LSTM
# ============================================================

model = Sequential([

    LSTM(
        128,
        return_sequences=True,
        input_shape=(30, 2048)
    ),

    Dropout(0.4),

    LSTM(
        64,
        return_sequences=False
    ),

    Dropout(0.4),

    Dense(
        32,
        activation="relu"
    ),

    Dropout(0.3),

    Dense(
        2,
        activation="softmax"
    )

])


# ============================================================
# COMPILE
# ============================================================

optimizer = tf.keras.optimizers.Adam(
    learning_rate=0.0005
)


model.compile(
    optimizer=optimizer,
    loss="categorical_crossentropy",
    metrics=["accuracy"]
)


print("\n========================================")
print("MODEL")
print("========================================")

model.summary()


# ============================================================
# CALLBACKS
# ============================================================

early_stopping = EarlyStopping(
    monitor="val_loss",
    patience=5,
    restore_best_weights=True,
    verbose=1
)


reduce_lr = ReduceLROnPlateau(
    monitor="val_loss",
    factor=0.5,
    patience=2,
    min_lr=1e-6,
    verbose=1
)


checkpoint = ModelCheckpoint(
    MODEL_PATH,
    monitor="val_accuracy",
    save_best_only=True,
    mode="max",
    verbose=1
)


# ============================================================
# TRAIN
# ============================================================

print("\n========================================")
print("STARTING TEMPORAL LSTM TRAINING")
print("========================================")


history = model.fit(

    X_train,
    y_train_cat,

    validation_data=(
        X_val,
        y_val_cat
    ),

    epochs=30,

    batch_size=16,

    callbacks=[
        early_stopping,
        reduce_lr,
        checkpoint
    ],

    verbose=1
)


# ============================================================
# LOAD BEST MODEL
# ============================================================

print("\nLoading best model...")

best_model = tf.keras.models.load_model(
    MODEL_PATH
)


# ============================================================
# TEST EVALUATION
# ============================================================

print("\n========================================")
print("FINAL TEST EVALUATION")
print("========================================")


test_loss, test_accuracy = best_model.evaluate(
    X_test,
    y_test_cat,
    verbose=1
)


print(
    f"\nTest Loss: {test_loss:.4f}"
)

print(
    f"Test Accuracy: "
    f"{test_accuracy * 100:.2f}%"
)


# ============================================================
# PREDICTIONS
# ============================================================

y_pred_probability = best_model.predict(
    X_test,
    verbose=1
)


y_pred = np.argmax(
    y_pred_probability,
    axis=1
)


# ============================================================
# CLASSIFICATION REPORT
# ============================================================

print("\n========================================")
print("CLASSIFICATION REPORT")
print("========================================")


print(
    classification_report(
        y_test,
        y_pred,
        target_names=[
            "REAL",
            "FAKE"
        ],
        digits=4
    )
)


# ============================================================
# CONFUSION MATRIX
# ============================================================

cm = confusion_matrix(
    y_test,
    y_pred
)


print("\n========================================")
print("CONFUSION MATRIX")
print("========================================")

print(cm)


disp = ConfusionMatrixDisplay(
    confusion_matrix=cm,
    display_labels=[
        "REAL",
        "FAKE"
    ]
)

disp.plot()

plt.title(
    "Temporal LSTM Confusion Matrix"
)

plt.savefig(
    os.path.join(
        RESULTS_PATH,
        "confusion_matrix.png"
    ),
    dpi=300,
    bbox_inches="tight"
)

plt.close()


# ============================================================
# ACCURACY GRAPH
# ============================================================

plt.figure()

plt.plot(
    history.history["accuracy"]
)

plt.plot(
    history.history["val_accuracy"]
)

plt.title(
    "Temporal LSTM Accuracy"
)

plt.xlabel(
    "Epoch"
)

plt.ylabel(
    "Accuracy"
)

plt.legend([
    "Training",
    "Validation"
])

plt.savefig(
    os.path.join(
        RESULTS_PATH,
        "accuracy.png"
    ),
    dpi=300,
    bbox_inches="tight"
)

plt.close()


# ============================================================
# LOSS GRAPH
# ============================================================

plt.figure()

plt.plot(
    history.history["loss"]
)

plt.plot(
    history.history["val_loss"]
)

plt.title(
    "Temporal LSTM Loss"
)

plt.xlabel(
    "Epoch"
)

plt.ylabel(
    "Loss"
)

plt.legend([
    "Training",
    "Validation"
])

plt.savefig(
    os.path.join(
        RESULTS_PATH,
        "loss.png"
    ),
    dpi=300,
    bbox_inches="tight"
)

plt.close()


# ============================================================
# FINISHED
# ============================================================

print("\n========================================")
print("TRAINING COMPLETE")
print("========================================")

print(
    "Best model:",
    MODEL_PATH
)

print(
    "Results:",
    RESULTS_PATH
)

print(
    "Saved split indices:",
    SPLIT_PATH
)