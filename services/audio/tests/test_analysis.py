from __future__ import annotations

import json

import numpy as np
import pytest
import soundfile
from fastapi.testclient import TestClient

from resonance_audio import ANALYSIS_VERSION
from resonance_audio.analyse import analyse_file, analyse_samples
from resonance_audio.api import app
from resonance_audio.decode import RATE, TrackError, decode
from resonance_audio.encode import encode
from resonance_audio.seed import FOLDER
from resonance_audio.synth import Score, Section, render, write_wav
from resonance_audio.tracks import SCORES as ALL

DRUMS = ("four_floor", "hats")
# Three very different tracks. `pnpm seed` checks the other 21 against their true tempo.
SCORES = ALL[:3]


def simple(
    bpm: float, tonic: int, mode: str, chords=(0, 3, 4, 0), layers=("pad",), bars=8
) -> Score:
    section = Section("a", bars, (*layers, "bass_long"), chords)
    return Score("test", "Test", bpm, tonic, mode, 9, (section,))


def analyse_score(score: Score, folder):
    path = folder / "track.wav"
    write_wav(path, render(score))
    return analyse_file(path)


@pytest.fixture(scope="module")
def seeds(tmp_path_factory):
    return {s.slug: analyse_score(s, tmp_path_factory.mktemp(s.slug)) for s in SCORES}


@pytest.mark.parametrize("bpm", [64, 72, 86, 100, 128, 150])
def test_finds_the_true_tempo(bpm, tmp_path):
    result = analyse_score(simple(bpm, 0, "major", layers=DRUMS), tmp_path)
    assert result.rhythm.tempo == pytest.approx(bpm, rel=0.01)
    assert result.rhythm.clear


def test_very_fast_music_may_be_counted_at_half_speed(tmp_path):
    # A steady 172 is also a steady 86. Listeners disagree here too, so either is accepted.
    tempo = analyse_score(simple(172, 0, "major", layers=DRUMS), tmp_path).rhythm.tempo
    assert min(abs(tempo - 172), abs(tempo - 86)) < 1.5


@pytest.mark.parametrize("tonic,mode", [(0, "major"), (7, "major"), (9, "minor"), (1, "minor")])
def test_finds_the_true_key(tonic, mode, tmp_path):
    key = analyse_score(simple(100, tonic, mode), tmp_path).harmony.key
    assert (key.tonic, key.mode, key.clear) == (tonic, mode, True)


@pytest.mark.parametrize("score", SCORES, ids=lambda s: s.slug)
def test_seed_tempo_and_beats(score, seeds):
    rhythm = seeds[score.slug].rhythm
    assert rhythm.tempo == pytest.approx(score.bpm, rel=0.01)
    offset = np.array(rhythm.beats) / score.beat
    near = np.abs(offset - np.round(offset)) * score.beat < 0.07
    assert near.mean() > 0.9


@pytest.mark.parametrize("score", SCORES, ids=lambda s: s.slug)
def test_a_key_is_never_stated_wrongly(score, seeds):
    key = seeds[score.slug].harmony.key
    assert not key.clear or (key.tonic, key.mode) == (score.tonic, score.mode)
    assert key.clear or key.label == "Key unclear"


def test_no_saved_analysis_states_a_wrong_key_or_an_unrelated_tempo():
    for score in ALL:
        saved = json.loads((FOLDER / f"{score.slug}.json").read_text(encoding="utf-8"))["analysis"]
        assert saved["analysisVersion"] == ANALYSIS_VERSION
        key, rhythm = saved["harmony"]["key"], saved["rhythm"]
        if key["clear"]:
            assert (key["tonic"], key["mode"]) == (score.tonic, score.mode), score.title
        if rhythm["clear"]:
            # Half and double speed are the same pulse, counted differently.
            assert any(
                rhythm["tempo"] == pytest.approx(score.bpm * factor, rel=0.01)
                for factor in (0.5, 1, 2)
            ), score.title


def test_finds_sections_and_repeats(seeds):
    truth = SCORES[0].section_spans()
    structure = seeds["undertow"].structure
    assert [s.start for s in structure.sections] == pytest.approx([a for _, a, _ in truth], abs=1)
    groups = [s.group for s in structure.sections]
    assert groups[1] == groups[3] and groups[2] == groups[4] and groups[1] != groups[2]
    assert truth[structure.peak][0] == "chorus" and structure.peak_repeats


def test_noise_has_no_clear_key_or_pulse():
    noise = np.random.default_rng(4).standard_normal(RATE * 20).astype(np.float32) * 0.1
    result = analyse_samples(noise, "0" * 64)
    assert not result.harmony.key.clear
    assert not result.rhythm.clear


def test_same_file_gives_the_same_result(seeds, tmp_path):
    assert analyse_score(SCORES[1], tmp_path) == seeds["slow-glass"]


def test_volume_does_not_change_the_measurements():
    audio = render(simple(100, 0, "major", layers=DRUMS)).mean(axis=0)[::2].astype(np.float32)
    loud, quiet = analyse_samples(audio, "a"), analyse_samples(audio * 0.05, "a")
    assert loud.rhythm.tempo == quiet.rhythm.tempo
    assert loud.fingerprint == pytest.approx(quiet.fingerprint, abs=0.01)


def test_curves_share_one_length_and_the_fingerprint_is_normalised(seeds):
    for result in seeds.values():
        curves = result.curves.model_dump()
        step = curves.pop("step")
        lengths = {len(values) for values in curves.values()}
        assert len(lengths) == 1
        assert lengths.pop() * step == pytest.approx(result.source.duration, abs=step)
        assert np.linalg.norm(result.fingerprint) == pytest.approx(1, abs=1e-3)


@pytest.mark.parametrize(
    "suffix,codec", [("mp3", "libmp3lame"), ("flac", "flac"), ("ogg", None), ("m4a", "aac")]
)
def test_reads_every_supported_format(suffix, codec, tmp_path):
    path = tmp_path / f"track.{suffix}"
    seconds = 4
    wave = 0.4 * np.sin(2 * np.pi * 440 * np.arange(44100 * seconds) / 44100)
    if codec is None:
        soundfile.write(path, np.stack([wave, wave]).T, 44100, format="OGG", subtype="VORBIS")
    else:
        encode(path, codec, np.stack([wave, wave]), 44100)
    samples = decode(path)
    assert len(samples) / RATE == pytest.approx(seconds, abs=0.15)
    peak = np.argmax(np.abs(np.fft.rfft(samples))) * RATE / len(samples)
    assert peak == pytest.approx(440, abs=2)


def test_refuses_files_that_are_not_usable_audio(tmp_path):
    text = tmp_path / "song.mp3"
    text.write_bytes(b"this is not audio" * 100)
    with pytest.raises(TrackError):
        decode(text)
    write_wav(tmp_path / "short.wav", np.zeros((1, 44100)))
    with pytest.raises(TrackError, match="shorter"):
        decode(tmp_path / "short.wav")
    write_wav(tmp_path / "silent.wav", np.zeros((1, 44100 * 5)))
    with pytest.raises(TrackError, match="silent"):
        analyse_file(tmp_path / "silent.wav")


def test_api_reports_health_and_explains_bad_files():
    client = TestClient(app)
    assert client.get("/health").json()["ok"] is True
    answer = client.post("/analyse", content=b"nope")
    assert answer.status_code == 422
    assert answer.json()["detail"] == "The file could not be read as audio."
