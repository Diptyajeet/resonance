"""Joins pictures into a silent video. Used by scripts/demo.mjs."""

from __future__ import annotations

import sys
from fractions import Fraction
from pathlib import Path

import av

RATE = 30


def main() -> None:
    pictures = Path(sys.argv[1]).read_text().splitlines()
    with av.open(sys.argv[2], "w", options={"movflags": "faststart"}) as out:
        stream = out.add_stream("libx264", rate=RATE, options={"crf": "33", "preset": "slow"})
        context = stream.codec_context
        context.pix_fmt = "yuv420p"
        for number, path in enumerate(pictures):
            with av.open(path) as file:
                frame = next(file.decode(video=0))
            if number == 0:
                context.width, context.height = frame.width, frame.height
            frame = frame.reformat(context.width, context.height, "yuv420p")
            frame.pts, frame.time_base = number, Fraction(1, RATE)
            out.mux(stream.encode(frame))
        out.mux(stream.encode(None))


if __name__ == "__main__":
    main()
