"""Renders the seed tracks and saves the analysis of each one."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from .analyse import analyse_file
from .synth import SCORES, render, write_wav

ROOT = Path(__file__).resolve().parents[3]
AUDIO = ROOT / "seed-audio"
FIXTURES = ROOT / "packages" / "form" / "fixtures"


def main() -> None:
    # Windows consoles default to an encoding without the flat sign.
    sys.stdout.reconfigure(encoding="utf-8")
    FIXTURES.mkdir(parents=True, exist_ok=True)
    for score in SCORES:
        started = time.perf_counter()
        path = AUDIO / f"{score.slug}.wav"
        write_wav(path, render(score))
        result = analyse_file(path)
        data = json.dumps(result.model_dump(), ensure_ascii=False, separators=(",", ":"))
        (FIXTURES / f"{score.slug}.json").write_text(data + "\n", encoding="utf-8", newline="\n")
        print(
            f"{score.title}: {result.rhythm.tempo} BPM (true {score.bpm}), "
            f"{result.harmony.key.label}, "
            f"sections {[(s.start, s.group, s.energy) for s in result.structure.sections]}, "
            f"true {[(round(a, 1), n) for n, a, _ in score.section_spans()]}, "
            f"{time.perf_counter() - started:.1f}s"
        )


if __name__ == "__main__":
    main()
