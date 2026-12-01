"""Reuse the original ResNet feature pass for all sequence-conditioned Grad-CAM maps.

ResNet50(include_top=False, pooling="avg") ends in global average pooling
of conv5_block3_out. The fake-class gradient with respect to these maps
does not require differentiating earlier ResNet layers. Reuse the same
convolutional activations and one LSTM gradient for every sampled frame.
"""
import numpy as np


def extract_sequence_features(resnet, batch):
    import tensorflow as tf
    # Fail safely if a future feature extractor changes this architecture.
    conv = resnet.get_layer("conv5_block3_out")
    pooling = resnet.layers[-1]
    if (not isinstance(pooling, tf.keras.layers.GlobalAveragePooling2D)
            or pooling.input is not conv.output
            or pooling.data_format != "channels_last"
            or pooling.keepdims):
        raise RuntimeError("Unexpected ResNet feature-pooling architecture")
    extractor = tf.keras.Model(resnet.input, [conv.output, resnet.output])
    activations, features = extractor.predict(batch, batch_size=8, verbose=0)
    if activations.ndim != 4 or activations.shape[0] != len(batch) or activations.shape[-1] != 2048:
        raise RuntimeError("Unexpected convolutional activation shape")
    if features.shape != (len(batch), 2048) or not np.isfinite(features).all():
        raise RuntimeError("Invalid ResNet features")
    return features, activations


def sequence_gradcam(resnet, model, activations, features):
    import tensorflow as tf
    maps = tf.convert_to_tensor(activations, dtype=tf.float32)
    pool = resnet.layers[-1]
    # Use the original feature values for the forward pass; the pooling
    # operation supplies the mathematically identical gradient to the maps.
    with tf.GradientTape(watch_accessed_variables=False) as tape:
        tape.watch(maps)
        pooled = pool(maps)
        reference = tf.convert_to_tensor(features, dtype=tf.float32)
        # Guard against unexpected architecture/numerical differences.
        tf.debugging.assert_near(pooled, reference, atol=1e-4, rtol=1e-4)
        sequence = reference + (pooled - tf.stop_gradient(pooled))
        fake_score = model(sequence[None, ...], training=False)[:, 1]
    gradients = tape.gradient(fake_score, maps)
    if gradients is None:
        raise RuntimeError("Grad-CAM gradient unavailable")
    # Each frame gets its own spatially averaged gradient and normalization.
    weights = tf.reduce_mean(gradients, axis=(1, 2), keepdims=True)
    heat = tf.maximum(tf.reduce_sum(maps * weights, axis=-1), 0)
    heat = tf.math.divide_no_nan(heat, tf.reduce_max(heat, axis=(1, 2), keepdims=True))
    result = heat.numpy()
    if not np.isfinite(result).all():
        raise RuntimeError("Invalid Grad-CAM map")
    return result
