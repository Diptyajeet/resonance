"""Original music made in code. Every track also knows its own true tempo, key and sections."""

from __future__ import annotations

import wave
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

RATE = 44100
SCALES = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10]}


@dataclass(frozen=True)
class Section:
    label: str
    bars: int
    layers: tuple[str, ...]
    chords: tuple[int, ...]
    gain: float = 1.0


@dataclass(frozen=True)
class Score:
    slug: str
    title: str
    bpm: float
    tonic: int
    mode: str
    seed: int
    sections: tuple[Section, ...]

    @property
    def beat(self) -> float:
        return 60.0 / self.bpm

    @property
    def duration(self) -> float:
        return sum(s.bars for s in self.sections) * 4 * self.beat

    def section_spans(self) -> list[tuple[str, float, float]]:
        spans, start = [], 0.0
        for section in self.sections:
            end = start + section.bars * 4 * self.beat
            spans.append((section.label, start, end))
            start = end
        return spans

    def degree(self, step: int, octave: int) -> float:
        """Frequency of a scale step, where step 0 is the tonic."""
        scale = SCALES[self.mode]
        midi = 12 * (octave + 1) + self.tonic + scale[step % 7] + 12 * (step // 7)
        return 440.0 * 2 ** ((midi - 69) / 12)


class Mix:
    def __init__(self, seconds: float, seed: int):
        self.left = np.zeros(int(seconds * RATE) + RATE * 2, dtype=np.float32)
        self.right = np.zeros_like(self.left)
        self.rng = np.random.default_rng(seed)

    def add(self, sound: np.ndarray, at: float, gain: float, pan: float = 0.0) -> None:
        start = max(0, int(round(at * RATE)))
        end = min(len(self.left), start + len(sound))
        if end <= start:
            return
        angle = (pan + 1) * np.pi / 4
        piece = sound[: end - start]
        self.left[start:end] += (piece * gain * np.cos(angle)).astype(np.float32)
        self.right[start:end] += (piece * gain * np.sin(angle)).astype(np.float32)


# --- Instruments -----------------------------------------------------------


def _time(seconds: float) -> np.ndarray:
    return np.arange(int(seconds * RATE)) / RATE


def _envelope(t: np.ndarray, attack: float, release: float) -> np.ndarray:
    length = t[-1] if len(t) else 0
    return np.clip(t / attack, 0, 1) * np.clip((length - t) / release, 0, 1)


@lru_cache(maxsize=64)
def _cycle(slope: float, harmonics: int, spread: float = 0.0) -> np.ndarray:
    """One cycle of a tone whose k-th harmonic has strength 1 / k**slope."""
    x = np.arange(4097) / 4096
    return sum(
        np.sin(2 * np.pi * k * x + (k - 1) * spread) / k**slope for k in range(1, harmonics + 1)
    )


def _tone(turns: np.ndarray, cycle: np.ndarray) -> np.ndarray:
    return np.interp(turns % 1.0, np.arange(4097) / 4096, cycle)


@lru_cache(maxsize=1)
def kick() -> np.ndarray:
    t = _time(0.34)
    phase = 2 * np.pi * (46 * t + 95 * 0.035 * (1 - np.exp(-t / 0.035)))
    return np.sin(phase) * np.exp(-t / 0.12) + 0.3 * np.sin(2 * np.pi * 1800 * t) * np.exp(
        -t / 0.003
    )


def noise_hit(rng: np.random.Generator, decay: float, low: float, body: float = 0.0) -> np.ndarray:
    t = _time(decay * 6)
    sos = butter(2, low, "highpass", fs=RATE, output="sos")
    hit = sosfilt(sos, rng.standard_normal(len(t))) * np.exp(-t / decay)
    return hit * 0.5 + body * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.06)


def bass(freq: float, seconds: float) -> np.ndarray:
    t = _time(seconds)
    tone = _tone(freq * t, _cycle(1.5, 6))
    return tone * _envelope(t, 0.008, 0.05) * np.exp(-t / 0.7)


@lru_cache(maxsize=32)
def pad(freq: float, seconds: float, bright: float) -> np.ndarray:
    t = _time(seconds)
    tone = np.zeros_like(t)
    for detune in (0.9975, 1.0, 1.0025):
        tone += _tone(freq * detune * t + detune, _cycle(2.6 - bright, 7, detune))
    return tone / 3 * _envelope(t, min(0.7, seconds / 3), min(1.0, seconds / 3))


def lead(freq: float, seconds: float) -> np.ndarray:
    t = _time(seconds)
    vibrato = 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.3, 0, 1)
    tone = _tone(freq * (t + np.cumsum(vibrato) / RATE), _cycle(1.15, 10))
    return tone * _envelope(t, 0.02, 0.09)


@lru_cache(maxsize=64)
def pluck(freq: float, seconds: float = 0.7) -> np.ndarray:
    t = _time(seconds)
    tone = sum(
        np.sin(2 * np.pi * freq * k * t) / k * np.exp(-t * (3.5 + 2.4 * k)) for k in range(1, 10)
    )
    return tone * _envelope(t, 0.002, 0.05)


@lru_cache(maxsize=64)
def bell(freq: float, seconds: float = 3.2) -> np.ndarray:
    t = _time(seconds)
    parts = [(1, 1, 1.1), (2.0, 0.55, 0.8), (3.01, 0.3, 0.45), (5.4, 0.14, 0.2)]
    tone = sum(g * np.sin(2 * np.pi * freq * r * t) * np.exp(-t / d) for r, g, d in parts)
    return tone * _envelope(t, 0.003, 0.2)


# --- Players: each plays one bar -------------------------------------------


def _chord(section: Section, bar: int) -> int:
    return section.chords[bar % len(section.chords)]


def play_four_floor(mix, score, section, at, bar):
    for beat in range(4):
        mix.add(kick(), at + beat * score.beat, 0.85 * section.gain)


def play_heartbeat(mix, score, section, at, bar):
    for beat, gain in ((0, 0.8), (1.5, 0.4), (2, 0.65)):
        mix.add(kick(), at + beat * score.beat, gain * section.gain)


def play_backbeat(mix, score, section, at, bar):
    for beat in (1, 3):
        hit = noise_hit(mix.rng, 0.055, 1200, 0.5)
        mix.add(hit, at + beat * score.beat, 0.42 * section.gain, 0.1)


def play_hats(mix, score, section, at, bar):
    for step in range(8):
        gain = 0.2 if step % 2 else 0.12
        hit = noise_hit(mix.rng, 0.022, 7000)
        mix.add(hit, at + step * score.beat / 2, gain * section.gain, 0.35)


def play_shaker(mix, score, section, at, bar):
    for step in range(16):
        gain = (0.13, 0.05, 0.09, 0.06)[step % 4]
        hit = noise_hit(mix.rng, 0.016, 5200)
        mix.add(hit, at + step * score.beat / 4, gain * section.gain, -0.4)


def play_bass_pulse(mix, score, section, at, bar):
    root = _chord(section, bar)
    for step in range(8):
        freq = score.degree(root, 1 if step % 4 != 3 else 2)
        mix.add(bass(freq, score.beat * 0.45), at + step * score.beat / 2, 0.36 * section.gain)


def play_bass_long(mix, score, section, at, bar):
    freq = score.degree(_chord(section, bar), 2)
    mix.add(bass(freq, score.beat * 3.6), at, 0.4 * section.gain)


def play_pad(mix, score, section, at, bar):
    root = _chord(section, bar)
    for i, step in enumerate((0, 2, 4)):
        tone = pad(score.degree(root + step, 3), score.beat * 4.4, 0.2)
        mix.add(tone, at, 0.15 * section.gain, (i - 1) * 0.6)


def play_wide_pad(mix, score, section, at, bar):
    root = _chord(section, bar)
    for i, step in enumerate((0, 2, 4, 7)):
        tone = pad(score.degree(root + step, 4), score.beat * 4.4, 0.75)
        mix.add(tone, at, 0.13 * section.gain, (i - 1.5) * 0.5)


def play_lead(mix, score, section, at, bar):
    root = _chord(section, bar)
    phrase = ((0, 1.5, 4), (1.5, 0.5, 2), (2, 1, 7), (3, 1, 4))
    for beat, length, step in phrase:
        tone = lead(score.degree(root + step, 4), score.beat * length)
        mix.add(tone, at + beat * score.beat, 0.13 * section.gain, -0.15)


def play_plucks(mix, score, section, at, bar):
    root = _chord(section, bar)
    pattern = (0, 4, 7, 2, 9, 4, 7, 11)
    for step, interval in enumerate(pattern):
        delay = 0.0 if step % 2 == 0 else score.beat * 0.06
        tone = pluck(score.degree(root + interval, 4))
        when = at + step * score.beat / 2 + delay
        mix.add(tone, when, 0.26 * section.gain, 0.5 * (-1) ** step)


def play_bells(mix, score, section, at, bar):
    root = _chord(section, bar)
    for beat, interval in ((0, 7), (1, 4), (2, 9), (3, 7)):
        tone = bell(score.degree(root + interval, 4))
        mix.add(tone, at + beat * score.beat, 0.17 * section.gain, 0.5 - beat / 3)


def play_arp(mix, score, section, at, bar):
    root = _chord(section, bar)
    for step in range(16):
        interval = (0, 2, 4, 7, 9, 7, 4, 2)[step % 8]
        tone = pluck(score.degree(root + interval, 5), 0.35)
        gain = 0.19 if step % 4 == 0 else 0.12
        mix.add(tone, at + step * score.beat / 4, gain * section.gain, 0.6 * (-1) ** (step // 2))


def play_marimba(mix, score, section, at, bar):
    root = _chord(section, bar)
    for step in range(12):
        interval = (0, 4, 7, 4, 2, 7)[step % 6]
        tone = bell(score.degree(root + interval, 3), 0.6)
        gain = 0.3 if step % 3 == 0 else 0.17
        mix.add(tone, at + step * score.beat / 3, gain * section.gain, 0.4 - (step % 3) * 0.4)


def play_organ(mix, score, section, at, bar):
    root = _chord(section, bar)
    for i, step in enumerate((0, 4, 7, 9)):
        tone = pad(score.degree(root + step, 3), score.beat * 4.1, 1.15)
        mix.add(tone, at, 0.11 * section.gain, (i - 1.5) * 0.3)


def play_drone(mix, score, section, at, bar):
    for step, octave in ((0, 2), (4, 2), (0, 3)):
        tone = pad(score.degree(step, octave), score.beat * 4.6, 0.5)
        mix.add(tone, at, 0.17 * section.gain, 0.3 * (octave - 2.5))


def play_stabs(mix, score, section, at, bar):
    root = _chord(section, bar)
    for beat in (0.5, 1.5, 2.75, 3.5):
        for step in (0, 2, 4):
            tone = lead(score.degree(root + step, 4), score.beat * 0.22)
            mix.add(tone, at + beat * score.beat, 0.1 * section.gain, 0.25)


def play_toms(mix, score, section, at, bar):
    for beat, tune in ((0, 1.0), (0.75, 1.5), (1.5, 1.25), (2, 1.0), (2.75, 1.5), (3.25, 1.75)):
        t = _time(0.4)
        tone = np.sin(2 * np.pi * (72 * tune * t + 0.5 * (1 - np.exp(-t / 0.03))))
        mix.add(tone * np.exp(-t / 0.13), at + beat * score.beat, 0.6 * section.gain, tune - 1.35)


def play_swing(mix, score, section, at, bar):
    for beat, gain in ((0, 0.13), (1, 0.18), (1.67, 0.1), (2, 0.13), (3, 0.18), (3.67, 0.1)):
        hit = noise_hit(mix.rng, 0.05, 6000)
        mix.add(hit, at + beat * score.beat, gain * section.gain, 0.4)


def play_walking_bass(mix, score, section, at, bar):
    root = _chord(section, bar)
    for beat, step in enumerate((0, 2, 4, 5)):
        tone = bass(score.degree(root + step, 2), score.beat * 0.9)
        mix.add(tone, at + beat * score.beat, 0.4 * section.gain)


def play_hiss(mix, score, section, at, bar):
    seconds = score.beat * 4
    t = _time(seconds)
    sos = butter(2, [1200, 6500], "bandpass", fs=RATE, output="sos")
    swell = 0.55 + 0.45 * np.sin(np.pi * t / seconds)
    noise = sosfilt(sos, mix.rng.standard_normal(len(t))) * swell
    mix.add(noise * _envelope(t, 0.3, 0.3), at, 0.11 * section.gain, 0.2 * (-1) ** bar)


def play_song(mix, score, section, at, bar):
    """A slow tune over two bars, for tracks led by a melody."""
    root = _chord(section, bar)
    phrase = ((0, 2, 7), (2, 1, 8), (3, 1, 6)) if bar % 2 == 0 else ((0, 3, 4), (3, 1, 5))
    for beat, length, step in phrase:
        tone = lead(score.degree(root + step, 4), score.beat * length * 0.97)
        mix.add(tone, at + beat * score.beat, 0.15 * section.gain, 0.1)


PLAYERS = {
    "four_floor": play_four_floor,
    "heartbeat": play_heartbeat,
    "backbeat": play_backbeat,
    "hats": play_hats,
    "shaker": play_shaker,
    "bass_pulse": play_bass_pulse,
    "bass_long": play_bass_long,
    "pad": play_pad,
    "wide_pad": play_wide_pad,
    "lead": play_lead,
    "plucks": play_plucks,
    "bells": play_bells,
    "arp": play_arp,
    "marimba": play_marimba,
    "organ": play_organ,
    "drone": play_drone,
    "stabs": play_stabs,
    "toms": play_toms,
    "swing": play_swing,
    "walking_bass": play_walking_bass,
    "hiss": play_hiss,
    "song": play_song,
}


def render(score: Score) -> np.ndarray:
    """Returns stereo samples with shape (2, n), peaking at -1 dB."""
    mix = Mix(score.duration, score.seed)
    at = 0.0
    for section in score.sections:
        for bar in range(section.bars):
            for layer in section.layers:
                PLAYERS[layer](mix, score, section, at, bar)
            at += 4 * score.beat
    audio = np.stack([mix.left, mix.right])[:, : int(score.duration * RATE)]
    fade = min(int(0.4 * RATE), audio.shape[1])
    audio[:, -fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    # A soft limit keeps the busy sections warm instead of clipping.
    audio = np.tanh(audio * 0.9)
    return audio * (0.891 / max(float(np.max(np.abs(audio))), 1e-9))


def write_wav(path: Path, audio: np.ndarray, rate: int = RATE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.round(np.atleast_2d(audio).T * 32767).astype("<i2")
    with wave.open(str(path), "wb") as file:
        file.setnchannels(data.shape[1])
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes(data.tobytes())
