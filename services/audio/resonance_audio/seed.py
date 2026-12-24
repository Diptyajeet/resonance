"""Renders the seed tracks, saves them as MP3 and analyses each file as if it were an upload.

Usage: python -m resonance_audio.seed [--keep-audio] [slug ...]
"""

from __future__ import annotations

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from .analyse import analyse_file
from .encode import encode
from .synth import RATE, Score, render
from .tracks import SCORES

FOLDER = Path(__file__).resolve().parents[3] / "apps" / "web" / "public" / "tracks"


def make(score: Score, keep_audio: bool) -> str:
    path = FOLDER / f"{score.slug}.mp3"
    if not keep_audio:
        encode(path, "libmp3lame", render(score), RATE, 96_000)
    result = analyse_file(path)
    data = {"title": score.title, "analysis": result.model_dump()}
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    path.with_suffix(".json").write_text(text + "\n", encoding="utf-8", newline="\n")
    key, rhythm = result.harmony.key, result.rhythm
    wrong = "" if abs(rhythm.tempo - score.bpm) < 1.5 else "  <- tempo differs"
    if key.clear and (key.tonic, key.mode) != (score.tonic, score.mode):
        wrong += "  <- key differs"
    if not rhythm.clear:
        wrong += "  (pulse unclear)"
    return (
        f"{score.title:16} {rhythm.tempo:6} of {score.bpm:<4} {key.label:12} "
        f"{len(result.structure.sections)} of {len(score.sections)} sections{wrong}"
    )


def main() -> None:
    # Windows consoles default to an encoding without the flat sign.
    sys.stdout.reconfigure(encoding="utf-8")
    FOLDER.mkdir(parents=True, exist_ok=True)
    keep_audio = "--keep-audio" in sys.argv
    wanted = {arg for arg in sys.argv[1:] if not arg.startswith("--")}
    scores = [s for s in SCORES if not wanted or s.slug in wanted]
    # Two at a time keeps memory under 1 GB.
    with ProcessPoolExecutor(max_workers=min(2, len(scores))) as pool:
        for line in pool.map(make, scores, [keep_audio] * len(scores)):
            print(line, flush=True)


if __name__ == "__main__":
    main()
