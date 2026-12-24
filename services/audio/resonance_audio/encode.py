"""Writes compressed audio."""

from __future__ import annotations

from pathlib import Path

import av
import numpy as np


def encode(path: Path, codec: str, audio: np.ndarray, rate: int, bit_rate: int = 128_000) -> None:
    """Saves samples with shape (2, n) in the container the file name asks for."""
    with av.open(str(path), "w") as out:
        stream = out.add_stream(codec, rate=rate, layout="stereo")
        stream.bit_rate = bit_rate
        context = stream.codec_context
        context.open()
        resampler = av.AudioResampler(
            format=context.format, layout="stereo", rate=rate, frame_size=context.frame_size or 1024
        )
        frame = av.AudioFrame.from_ndarray(
            np.ascontiguousarray(audio, dtype=np.float32), format="fltp", layout="stereo"
        )
        frame.sample_rate = rate
        for piece in (*resampler.resample(frame), *resampler.resample(None)):
            out.mux(stream.encode(piece))
        out.mux(stream.encode(None))
