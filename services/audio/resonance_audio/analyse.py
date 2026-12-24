"""Measures a track. Works in blocks, so a ten-minute file never needs a full spectrogram."""

from __future__ import annotations

from pathlib import Path
from typing import Protocol

import librosa
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter, uniform_filter1d
from scipy.signal import find_peaks
from sklearn.cluster import AgglomerativeClustering

from . import ANALYSIS_VERSION
from .decode import RATE, decode, normalise, sha256
from .schema import (
    Analysis,
    Curves,
    Harmony,
    Key,
    Rhythm,
    Section,
    Source,
    Stems,
    Structure,
    Timbre,
)

HOP = 512
FFT = 2048
CHROMA_FFT = 8192
BLOCK = 1024  # frames
PAD = 16  # extra frames each side, so filters see across block edges
FPS = RATE / HOP
STEP = 0.1  # seconds between published curve values

NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"]
# How often each note appears in major and minor music (Albrecht and Shanahan, 2013).
MAJOR = np.array([238, 6, 111, 6, 137, 94, 16, 214, 9, 80, 8, 81]) / 238
MINOR = np.array([220, 6, 104, 123, 19, 103, 12, 214, 62, 22, 61, 52]) / 238


class Progress(Protocol):
    """Told how far each stage is, and what it found once it knows."""

    def __call__(self, stage: str, done: float, found: object = None) -> None: ...


def _silent(stage: str, done: float, found: object = None) -> None:
    pass


def _spectrum(samples: np.ndarray, first: int, count: int, size: int) -> np.ndarray:
    """Magnitudes of frames first..first+count, treating the outside of the track as silence."""
    start = first * HOP - size // 2
    end = start + (count - 1) * HOP + size
    piece = samples[max(0, start) : max(0, min(len(samples), end))]
    piece = np.pad(piece, (max(0, -start), max(0, end - max(len(samples), start))))
    piece = piece[: end - start]
    return np.abs(librosa.stft(piece, n_fft=size, hop_length=HOP, center=False))


def _scale(values: np.ndarray, low: float = 2, high: float = 98) -> np.ndarray:
    bottom, top = np.percentile(values, [low, high])
    if top - bottom < 1e-9:
        return np.zeros_like(values)
    return np.clip((values - bottom) / (top - bottom), 0, 1)


def _tuning(samples: np.ndarray) -> float:
    """How far the track sits from A = 440 Hz, as a fraction of a semitone."""
    size = 4 * FFT
    middle = samples[max(0, len(samples) // 2 - 10 * RATE) :][: 20 * RATE]
    mag = np.abs(librosa.stft(middle, n_fft=size, hop_length=size // 2)).mean(axis=1)
    peaks, _ = find_peaks(mag, height=mag.max() * 0.02)
    peaks = peaks[(peaks * RATE / size > 150) & (peaks * RATE / size < 2000)]
    if len(peaks) == 0:
        return 0.0
    a, b, c = (np.log(mag[peaks + k] + 1e-12) for k in (-1, 0, 1))
    exact = peaks + 0.5 * (a - c) / np.minimum(a - 2 * b + c, -1e-9)
    semitones = 12 * np.log2(exact * RATE / size / 440)
    # Average on a circle, because -0.5 and +0.5 are the same place.
    turn = np.sum(mag[peaks] * np.exp(2j * np.pi * semitones))
    return round(float(np.angle(turn) / (2 * np.pi)), 2)


def _notes(mag: np.ndarray, tuning: float) -> tuple[np.ndarray, np.ndarray]:
    """Strength of the 12 notes per frame, from true spectral peaks only.

    Counting every bin would let drums, which fill the spectrum evenly, vote for all 12 notes.
    """
    mag = mag[: int(2200 * CHROMA_FFT / RATE)]
    usual = np.exp(uniform_filter1d(np.log(mag + 1e-9), 61, axis=0))
    floor = np.maximum(usual * 4, mag.max(axis=0) * 0.01)
    middle = mag[1:-1]
    is_peak = (middle > mag[:-2]) & (middle >= mag[2:]) & (middle > floor[1:-1])
    bins, frames = np.nonzero(is_peak)
    bins += 1
    a, b, c = (np.log(mag[bins + k, frames] + 1e-12) for k in (-1, 0, 1))
    shift = np.clip(0.5 * (a - c) / np.minimum(a - 2 * b + c, -1e-9), -0.5, 0.5)
    hertz = (bins + shift) * RATE / CHROMA_FFT
    notes = 12 * np.log2(hertz / 440) + 9 - tuning
    cell = np.round(notes).astype(int) % 12 * mag.shape[1] + frames
    strength = mag[bins, frames]

    def gather(use: np.ndarray, weight: np.ndarray) -> np.ndarray:
        total = np.bincount(cell[use], weight[use], minlength=12 * mag.shape[1])
        return total.reshape(12, -1).astype(np.float32)

    # Overtones fade in high octaves, so fundamentals count for more.
    chroma = gather((hertz > 100) & (hertz < 2100), strength * np.exp(-hertz / 900))
    bass = gather((hertz > 50) & (hertz < 210), strength)
    # A kick drum slides through pitches. A bass note holds one.
    return chroma, median_filter(bass, size=(1, 11))


def _measure(samples: np.ndarray, progress: Progress) -> dict[str, np.ndarray]:
    frames = 1 + len(samples) // HOP
    freqs = librosa.fft_frequencies(sr=RATE, n_fft=FFT)
    mel_basis = librosa.filters.mel(sr=RATE, n_fft=FFT, n_mels=64)
    tuning = _tuning(samples)
    out: dict[str, list[np.ndarray]] = {
        k: []
        for k in (
            "energy",
            "low",
            "harmonic",
            "percussive",
            "centroid",
            "flatness",
            "mel",
            "chroma",
            "bass",
        )
    }
    for first in range(0, frames, BLOCK):
        count = min(BLOCK, frames - first)
        keep = slice(PAD, PAD + count)
        mag = _spectrum(samples, first - PAD, count + 2 * PAD, FFT)
        # Held notes are smooth along time and hits are smooth along pitch. Splitting the
        # mel bands instead of all 1,025 bins costs an eighth of the time.
        bands = np.sqrt(mel_basis @ mag**2)
        held = median_filter(bands, size=(1, 17))[:, keep] ** 2
        struck = median_filter(bands, size=(13, 1))[:, keep] ** 2
        hit = bands[:, keep] ** 2 * struck / (held + struck + 1e-12)
        mag = mag[:, keep]
        power = mag**2
        total = power.sum(axis=0) + 1e-9
        out["energy"].append(np.sqrt(total))
        out["low"].append(np.sqrt(power[freqs < 160].sum(axis=0)))
        out["harmonic"].append((bands[:, keep] ** 2 - hit).sum(axis=0))
        out["percussive"].append(hit.sum(axis=0))
        out["centroid"].append((freqs[:, None] * mag).sum(axis=0) / (mag.sum(axis=0) + 1e-9))
        band = power[(freqs > 80) & (freqs < 9000)] + 1e-10
        out["flatness"].append(np.exp(np.log(band).mean(axis=0)) / band.mean(axis=0))
        out["mel"].append(mel_basis @ power)
        chroma, bass = _notes(_spectrum(samples, first, count, CHROMA_FFT), tuning)
        out["chroma"].append(chroma)
        out["bass"].append(bass)
        progress("measure", (first + count) / frames)
    return {k: np.concatenate(v, axis=-1).astype(np.float32) for k, v in out.items()}


def _track_beats(onset: np.ndarray, period: float) -> np.ndarray:
    """Ellis's method: the best chain of beats lands on onsets and keeps an even gap."""
    local = gaussian_filter1d(onset / (onset.std() + 1e-9), period / 32)
    gaps = np.arange(int(round(period * 0.5)), int(round(period * 2)) + 1)
    cost = -100 * np.log(gaps / period) ** 2
    score = local.copy()
    previous = np.full(len(local), -1)
    for i in range(gaps[0], len(local)):
        usable = gaps[: np.searchsorted(gaps, i, side="right")]
        options = score[i - usable] + cost[: len(usable)]
        best = int(np.argmax(options))
        if options[best] > 0:
            score[i] += options[best]
            previous[i] = i - usable[best]
    tail = max(0, len(score) - int(period * 1.5))
    beats = [tail + int(np.argmax(score[tail:]))]
    while previous[beats[-1]] >= 0:
        beats.append(int(previous[beats[-1]]))
    return np.array(beats[::-1])


def _echo(strength: np.ndarray) -> np.ndarray:
    """How well a curve matches itself after each delay, up to eight seconds."""
    centred = strength - gaussian_filter1d(strength, FPS)
    size = min(len(centred), int(FPS * 8))
    spectrum = np.fft.rfft(centred, 2 * len(centred))
    match = np.fft.irfft(np.abs(spectrum) ** 2)[:size]
    # Longer delays compare fewer frames, so undo that shrinkage.
    return match / (match[0] + 1e-9) * len(centred) / (len(centred) - np.arange(size))


def _rhythm(mel_db: np.ndarray) -> tuple[Rhythm, np.ndarray]:
    onset = librosa.onset.onset_strength(S=mel_db, sr=RATE, hop_length=HOP)
    onset = np.nan_to_num(onset)
    # Hats and strums often run at twice the beat. The bass band shows which hits are beats.
    bass = np.nan_to_num(librosa.onset.onset_strength(S=mel_db[:5], sr=RATE, hop_length=HOP))
    pulse = onset / (onset.std() + 1e-9) + bass / (bass.std() + 1e-9)
    correlation, bass_correlation = _echo(pulse), _echo(bass)
    size = len(correlation)

    # Tenths of a frame: a small error in one beat is four times larger after four beats.
    lags = np.arange(FPS * 60 / 200, min(size - 1, FPS * 60 / 50), 0.1)
    if len(lags) == 0:
        tempo, strength = 0.0, 0.0
    else:
        # A true beat also repeats after two, three and four beats. Half a beat or a beat and
        # a half fails at least one of those. People favour tempos near 110.
        def at(lag: np.ndarray) -> np.ndarray:
            return np.interp(lag, np.arange(size), correlation)

        repeats = np.array([at(lags * k) for k in (1, 2, 3, 4)])
        support = np.maximum(repeats.mean(axis=0) + repeats.min(axis=0), 0) ** 2
        prior = np.exp(-0.5 * (np.log2(60 * FPS / lags / 110) / 1.1) ** 2)
        lag = float(lags[np.argmax(support * prior)])
        # Bars and pairs of beats repeat even better than beats do. If the halfway point is
        # nearly as strong, it is the beat, unless the bass plays only on the slower count.
        halfway, whole = at(np.array([lag / 2, lag]))
        bass_halfway, bass_whole = np.interp([lag / 2, lag], np.arange(size), bass_correlation)
        bass_objects = bass_whole > 0.15 and bass_halfway < 0.25 * bass_whole
        if 60 * FPS / lag * 2 <= 160 and halfway > 0.78 * whole and not bass_objects:
            lag /= 2
        # Refine over eight beats, where one frame of error matters eight times less.
        span = np.linspace(lag - 0.75, lag + 0.75, 301)
        fine = span[np.argmax(at(span * 8) + at(span * 4))] if lag * 8.1 < size else lag
        tempo = 60 * FPS / float(fine)
        strength = float(np.clip(at(np.array([fine]))[0], 0, 1))

    confidence = float(np.clip((strength - 0.05) / 0.45, 0, 1))
    beats = np.array([], dtype=int)
    if tempo > 0:
        beats = _track_beats(onset, 60 * FPS / tempo)
    level = _scale(onset, 5, 99.5)
    # An attack can land a frame or two either side of the tracked beat.
    hits = [float(level[max(0, b - 2) : b + 3].max()) for b in beats]
    rhythm = Rhythm(
        tempo=round(tempo, 1),
        tempo_confidence=round(confidence, 3),
        clear=confidence >= 0.35,
        beats=[round(float(b) / FPS, 3) for b in beats],
        beat_strength=[round(h, 3) for h in hits],
    )
    return rhythm, level


def _key(chroma: np.ndarray, bass: np.ndarray) -> Key:
    """Takes the strength of the 12 notes in every frame, overall and in the bass."""
    notes, low = chroma.mean(axis=1), bass.mean(axis=1)
    if notes.sum() < 1e-9:
        return Key(tonic=0, mode="major", confidence=0, clear=False, label="Key unclear")
    fits = np.array(
        [
            np.corrcoef(notes, np.roll(profile, tonic))[0, 1]
            for profile in (MAJOR, MINOR)
            for tonic in range(12)
        ]
    )
    # A minor and C major share every note, so note counts alone cannot separate them. Two more
    # clues can: which notes the bass holds, and where the music starts and ends.
    low = low / (low.max() + 1e-9)
    ends = int(FPS * 4)
    home = sum(part.mean(axis=1) for part in (chroma[:, :ends], chroma[:, -2 * ends : -ends]))
    deep = sum(part.mean(axis=1) for part in (bass[:, :ends], bass[:, -2 * ends : -ends]))
    home = home / (home.max() + 1e-9) * 0.5 + deep / (deep.max() + 1e-9) * 0.5
    scores = np.nan_to_num(fits) + 0.2 * np.tile(low, 2) + 0.3 * np.tile(home, 2)
    order = np.argsort(-scores, kind="stable")
    best = int(order[0])
    margin = scores[best] - scores[order[1]]
    confidence = float(np.clip((fits[best] - 0.3) / 0.4, 0, 1) * np.clip(margin / 0.15, 0, 1))
    tonic, mode = best % 12, "major" if best < 12 else "minor"
    relative = (tonic + (9 if mode == "major" else 3)) % 12
    if home[relative] > home[tonic]:
        confidence *= 0.3
    clear = confidence >= 0.5
    label = f"{NOTE_NAMES[tonic]} {mode}" if clear else "Key unclear"
    return Key(tonic=tonic, mode=mode, confidence=round(confidence, 3), clear=clear, label=label)


def _unit_rows(rows: np.ndarray) -> np.ndarray:
    return rows / (np.linalg.norm(rows, axis=1, keepdims=True) + 1e-9)


def _boundaries(features: np.ndarray, seconds_per_row: float) -> list[int]:
    """Finds where the self-similarity matrix changes from one block to another."""
    count = len(features)
    half = int(round(8 / seconds_per_row))
    if count < half * 2:
        return [0, count]
    unit = _unit_rows(features)
    similarity = unit @ unit.T
    offsets = np.arange(-half, half) + 0.5
    taper = np.exp(-0.5 * (offsets / (half * 0.5)) ** 2)
    kernel = np.outer(taper, taper) * np.sign(np.outer(offsets, offsets))
    padded = np.pad(similarity, half, mode="edge")
    novelty = (
        np.array(
            [(padded[i : i + 2 * half, i : i + 2 * half] * kernel).sum() for i in range(count)]
        )
        / np.abs(kernel).sum()
    )
    peaks, _ = find_peaks(
        novelty,
        distance=max(1, int(6 / seconds_per_row)),
        prominence=max(0.03, novelty.std() / 2),
    )
    edge = int(4 / seconds_per_row)
    inner = [int(p) for p in peaks if edge <= p <= count - edge]
    return [0, *inner, count]


def _structure(
    mel_db: np.ndarray, chroma: np.ndarray, energy: np.ndarray, duration: float
) -> Structure:
    # Half-second rows, capped so the matrix stays small for long tracks.
    row = max(1, int(FPS * max(0.5, duration / 1000)))
    starts = np.arange(0, mel_db.shape[1], row)

    def pool(values: np.ndarray) -> np.ndarray:
        sums = np.add.reduceat(values, starts, axis=1)
        return (sums / np.diff(np.append(starts, values.shape[1]))).T

    mfcc = pool(librosa.feature.mfcc(S=mel_db, n_mfcc=13))
    mfcc = (mfcc - mfcc.mean(axis=0)) / (mfcc.std(axis=0) + 4.0)
    notes = pool(chroma)
    loud = pool(energy[None, :])
    features = np.hstack([mfcc, (notes - notes.mean(axis=0)) * 1.2, (loud - loud.mean()) * 4])
    features = gaussian_filter1d(features, 1.0, axis=0)
    seconds = row / FPS
    edges = _boundaries(features, seconds)
    spans = list(zip(edges[:-1], edges[1:], strict=True))

    means = np.array([features[a:b].mean(axis=0) for a, b in spans])
    if len(spans) > 1:
        raw = AgglomerativeClustering(
            n_clusters=None, distance_threshold=0.35, metric="cosine", linkage="average"
        ).fit_predict(means)
    else:
        raw = np.zeros(1, dtype=int)
    names: dict[int, int] = {}
    groups = [names.setdefault(int(g), len(names)) for g in raw]

    sections = []
    for (a, b), group in zip(spans, groups, strict=True):
        tone = notes[a:b].mean(axis=0)
        sections.append(
            Section(
                start=round(a * seconds, 2),
                end=round(duration if b == edges[-1] else b * seconds, 2),
                group=group,
                energy=round(float(np.clip(loud[a:b].mean(), 0, 1)), 3),
                chroma=[round(float(v), 3) for v in tone / (tone.max() + 1e-9)],
            )
        )
    peak = int(np.argmax([s.energy for s in sections]))
    return Structure(sections=sections, peak=peak, peak_repeats=groups.count(groups[peak]) > 1)


def _mean_notes(chroma: np.ndarray) -> np.ndarray:
    mean = chroma.mean(axis=1)
    return mean / (mean.max() + 1e-9)


def analyse_samples(samples: np.ndarray, digest: str, progress: Progress = _silent) -> Analysis:
    samples, loudness = normalise(samples)
    duration = len(samples) / RATE
    m = _measure(samples, progress)
    mel_db = librosa.power_to_db(m["mel"], ref=1.0, top_db=80)

    rhythm, onset = _rhythm(mel_db)
    progress("rhythm", 1, rhythm)

    # Sum energy, not peaks, so a short loud click does not outvote a held chord.
    key = _key(m["chroma"], m["bass"])
    chroma = m["chroma"] / (m["chroma"].max(axis=0, keepdims=True) + 1e-6)
    smooth = gaussian_filter1d(m["chroma"], FPS * 0.35, axis=1)
    profile = np.roll(MAJOR if key.mode == "major" else MINOR, key.tonic)
    centred = smooth - smooth.mean(axis=0)
    fit = ((profile - profile.mean()) @ centred) / (
        np.linalg.norm(profile - profile.mean()) * np.linalg.norm(centred, axis=0) + 1e-9
    )
    tension = np.clip((1 - fit) / 1.2, 0, 1)
    share = smooth / (smooth.sum(axis=0) + 1e-9)
    clarity = np.clip((share.max(axis=0) - 1 / 12) / 0.3, 0, 1)
    harmony = Harmony(key=key, chroma=[round(float(v), 3) for v in _mean_notes(m["chroma"])])
    progress("harmony", 1, harmony)

    # Decibels follow hearing. The 40 dB floor stops silence from stretching the scale.
    energy_db = 20 * np.log10(m["energy"] + 1e-6)
    top = np.percentile(energy_db, 99)
    loud = np.clip(gaussian_filter1d((energy_db - top + 40) / 40, FPS * 0.25), 0, 1)
    low = _scale(gaussian_filter1d(m["low"], FPS * 0.2), 0, 98)
    brightness = np.clip(np.log2(np.maximum(m["centroid"], 150) / 150) / np.log2(40), 0, 1)
    roughness = np.clip(1 + np.log10(m["flatness"] + 1e-6) / 5, 0, 1)
    harmonic, percussive = float(m["harmonic"].sum()), float(m["percussive"].sum())
    hit_share = m["percussive"] / (m["harmonic"] + m["percussive"] + 1e-9)
    mfcc = librosa.feature.mfcc(S=mel_db, n_mfcc=13)
    progress("timbre", 1)

    structure = _structure(mel_db, chroma, loud, duration)
    progress("structure", 1)

    times = np.arange(0, duration, STEP)
    frame_times = np.arange(len(loud)) / FPS

    def curve(values: np.ndarray, spread: float = 0.05) -> list[float]:
        soft = gaussian_filter1d(values, FPS * spread)
        return [round(float(v), 3) for v in np.clip(np.interp(times, frame_times, soft), 0, 1)]

    nearest = np.clip(np.round(times * FPS).astype(int), 0, len(loud) - 1)
    weight = m["energy"] / m["energy"].sum()
    bright_mean = float((brightness * weight).sum())
    rough_mean = float((roughness * weight).sum())
    chroma_mean = _mean_notes(m["chroma"])
    mfcc_mean, mfcc_spread = mfcc.mean(axis=1), mfcc.std(axis=1)
    ratio = percussive / (harmonic + percussive + 1e-9)

    # Notes are counted from the tonic, so the same tune in another key still matches.
    vector = np.concatenate(
        [
            np.roll(chroma_mean, -key.tonic) * 0.5,
            mfcc_mean[1:13] / 60,
            mfcc_spread[1:9] / 40,
            [
                np.log2(max(rhythm.tempo, 40) / 110),
                rhythm.tempo_confidence * 0.7,
                bright_mean * 1.5,
                rough_mean,
                ratio * 1.5,
                float(loud.std()) * 2,
                float(np.mean(tension)),
                0.4 if key.mode == "minor" else 0.0,
            ],
        ]
    )
    vector = vector / np.linalg.norm(vector)

    def listed(values: np.ndarray, places: int = 3) -> list[float]:
        return [round(float(v), places) for v in values]

    return Analysis(
        analysis_version=ANALYSIS_VERSION,
        source=Source(sha256=digest, duration=round(duration, 3), loudness=round(loudness, 2)),
        rhythm=rhythm,
        harmony=harmony,
        timbre=Timbre(
            brightness=round(bright_mean, 3),
            roughness=round(rough_mean, 3),
            mfcc_mean=listed(mfcc_mean, 2),
            mfcc_spread=listed(mfcc_spread, 2),
        ),
        structure=structure,
        stems=Stems(harmonic=round(1 - ratio, 3), percussive=round(ratio, 3)),
        curves=Curves(
            step=STEP,
            energy=curve(loud),
            onset=curve(onset, 0.02),
            low=curve(low),
            percussive=curve(hit_share),
            brightness=curve(brightness, 0.15),
            roughness=curve(roughness, 0.15),
            tension=curve(tension, 0.15),
            pitch=[int(p) for p in smooth.argmax(axis=0)[nearest]],
            pitch_clarity=curve(clarity),
        ),
        fingerprint=listed(vector, 5),
    )


def analyse_file(path: Path, progress: Progress = _silent) -> Analysis:
    digest = sha256(path)
    samples = decode(path)
    progress("decode", 1)
    return analyse_samples(samples, digest, progress)
