"""Reads any supported file as mono samples at one rate and one loudness."""

from __future__ import annotations

import hashlib
from pathlib import Path

import av
import numpy as np

RATE = 22050
MAX_SECONDS = 600
MAX_BYTES = 40 * 1024 * 1024
TARGET_DB = -20.0


class TrackError(Exception):
    """A problem with the file itself, worded for the person who uploaded it."""


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def decode(path: Path) -> np.ndarray:
    if path.stat().st_size > MAX_BYTES:
        raise TrackError("The file is larger than 40 MB.")
    blocks: list[np.ndarray] = []
    total = 0
    try:
        with av.open(str(path)) as container:
            if not container.streams.audio:
                raise TrackError("The file has no audio in it.")
            resampler = av.AudioResampler(format="flt", layout="mono", rate=RATE)
            for frame in container.decode(container.streams.audio[0]):
                for out in resampler.resample(frame):
                    block = out.to_ndarray().reshape(-1)
                    blocks.append(block)
                    total += len(block)
                if total > MAX_SECONDS * RATE:
                    raise TrackError("The track is longer than 10 minutes.")
            for out in resampler.resample(None):
                blocks.append(out.to_ndarray().reshape(-1))
    except av.FFmpegError as error:
        raise TrackError("The file could not be read as audio.") from error
    if not blocks:
        raise TrackError("The file has no audio in it.")
    samples = np.concatenate(blocks).astype(np.float32, copy=False)
    if len(samples) > MAX_SECONDS * RATE:
        raise TrackError("The track is longer than 10 minutes.")
    if len(samples) < RATE * 3:
        raise TrackError("The track is shorter than 3 seconds.")
    if not np.all(np.isfinite(samples)):
        raise TrackError("The file contains damaged audio.")
    return samples


def normalise(samples: np.ndarray) -> tuple[np.ndarray, float]:
    """Scales to a fixed level, ignoring quiet passages. Returns the original level too."""
    size = int(0.4 * RATE)
    usable = samples[: len(samples) // size * size].reshape(-1, size)
    power = np.mean(usable.astype(np.float64) ** 2, axis=1)
    loud = power[power > 1e-7]
    if len(loud) == 0:
        raise TrackError("The track is silent.")
    gated = loud[loud > np.mean(loud) * 0.1]
    level = float(10 * np.log10(np.mean(gated)))
    return samples * np.float32(10 ** ((TARGET_DB - level) / 20)), level
