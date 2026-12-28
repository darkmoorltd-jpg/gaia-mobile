#!/usr/bin/env python3
"""CPU-only ONNX graph contract and deterministic smoke inference for GAIA Silero VAD."""
from pathlib import Path
import sys
import numpy as np
import onnxruntime as ort

MODEL = Path("assets/models/silero_vad.onnx")
if not MODEL.is_file():
    raise SystemExit(f"Missing ONNX model: {MODEL}")

options = ort.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1
session = ort.InferenceSession(str(MODEL), sess_options=options, providers=["CPUExecutionProvider"])

expected_inputs = {
    "input": ("tensor(float)", [None, None]),
    "state": ("tensor(float)", [2, None, 128]),
    "sr": ("tensor(int64)", []),
}
expected_outputs = {
    "output": ("tensor(float)", [None, 1]),
    # The exported graph declares all recurrent-state dimensions dynamic.
    # Runtime inference below still enforces the concrete [2, 1, 128] contract.
    "stateN": ("tensor(float)", [None, None, None]),
}

def validate(meta, expected, label):
    actual = {item.name: item for item in meta}
    if set(actual) != set(expected):
        raise AssertionError(f"{label} names mismatch: expected {sorted(expected)}, got {sorted(actual)}")
    for name, (dtype, shape) in expected.items():
        item = actual[name]
        actual_shape = list(item.shape)
        shape_matches = len(actual_shape) == len(shape) and all(
            expected_dim is None or actual_dim == expected_dim
            for actual_dim, expected_dim in zip(actual_shape, shape)
        )
        if item.type != dtype or not shape_matches:
            raise AssertionError(
                f"{label} {name} mismatch: expected ({dtype}, {shape}), got ({item.type}, {actual_shape})"
            )

validate(session.get_inputs(), expected_inputs, "input")
validate(session.get_outputs(), expected_outputs, "output")

state = np.zeros((2, 1, 128), dtype=np.float32)
context_frame = np.zeros((1, 576), dtype=np.float32)
sample_rate = np.array(16000, dtype=np.int64)

# Silence smoke inference validates session creation, input binding, output names,
# output tensor dimensions, recurrent-state chaining and finite probability range.
for index in range(3):
    frame = np.zeros((1, 512), dtype=np.float32)
    audio = np.concatenate((context_frame[:, -64:], frame), axis=1)
    values = session.run(["output", "stateN"], {"input": audio, "state": state, "sr": sample_rate})
    probability, next_state = values
    if probability.shape != (1, 1) or next_state.shape != (2, 1, 128):
        raise AssertionError(f"Unexpected inference output shapes: {probability.shape}, {next_state.shape}")
    if not np.isfinite(probability).all() or not np.logical_and(probability >= 0, probability <= 1).all():
        raise AssertionError(f"Invalid speech probability: {probability}")
    if not np.isfinite(next_state).all():
        raise AssertionError("Non-finite recurrent state")
    state = next_state.astype(np.float32, copy=False)

# A deterministic non-silent input exercises a second input distribution. This
# is an execution smoke check, not a speech/noise accuracy assertion.
t = np.arange(512, dtype=np.float32) / 16000.0
tone = (0.08 * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.float32).reshape(1, 512)
audio = np.concatenate((np.zeros((1, 64), dtype=np.float32), tone), axis=1)
probability, next_state = session.run(["output", "stateN"], {"input": audio, "state": state, "sr": sample_rate})
if probability.shape != (1, 1) or not np.isfinite(probability).all() or not (0.0 <= float(probability[0, 0]) <= 1.0):
    raise AssertionError(f"Invalid tone smoke inference probability: {probability}")
if next_state.shape != (2, 1, 128) or not np.isfinite(next_state).all():
    raise AssertionError("Invalid recurrent state after tone smoke inference")

print(f"ONNX Runtime {ort.__version__}: tensor contract verified; 4 CPU smoke inferences passed")
print(f"Final deterministic smoke probability: {float(probability[0, 0]):.6f} (not an accuracy metric)")
