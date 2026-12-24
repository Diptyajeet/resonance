"""Measures time and peak memory for the longest track the service accepts."""

from __future__ import annotations

import datetime
import platform
import time

import numpy as np
import psutil

from .analyse import analyse_samples
from .decode import MAX_SECONDS, RATE
from .synth import render
from .tracks import SCORES


def main() -> None:
    bars = render(SCORES[0]).mean(axis=0)[::2].astype(np.float32)
    samples = np.resize(bars, MAX_SECONDS * RATE)
    started = time.perf_counter()
    analyse_samples(samples, "bench")
    seconds = time.perf_counter() - started
    memory = psutil.Process().memory_info()
    peak = getattr(memory, "peak_wset", memory.rss) / 1024**2
    print(f"{datetime.date.today()}, {platform.processor()}, Python {platform.python_version()}")
    print(f"10-minute track: {seconds:.1f} s, peak memory {peak:.0f} MB")


if __name__ == "__main__":
    main()
