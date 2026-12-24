"""The contract between this service and the web app. TypeScript types are generated from it."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Unit = Annotated[float, Field(ge=0, le=1)]


class Model(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        allow_inf_nan=False,
        serialize_by_alias=True,
    )


class Source(Model):
    sha256: str
    duration: float = Field(gt=0, le=600, description="Seconds")
    loudness: float = Field(description="Gated level of the source before normalising, in dBFS")


class Rhythm(Model):
    tempo: float = Field(ge=0, description="Beats per minute. 0 when no pulse was found")
    tempo_confidence: Unit
    clear: bool = Field(description="False when the pulse is too weak to state as fact")
    beats: list[float] = Field(description="Seconds")
    beat_strength: list[Unit]


class Key(Model):
    tonic: int = Field(ge=0, le=11, description="Pitch class, where 0 is C")
    mode: Literal["major", "minor"]
    confidence: Unit
    clear: bool
    label: str = Field(description='For people to read, such as "A minor" or "Key unclear"')


class Harmony(Model):
    key: Key
    chroma: list[Unit] = Field(min_length=12, max_length=12)


class Timbre(Model):
    brightness: Unit
    roughness: Unit
    mfcc_mean: list[float] = Field(min_length=13, max_length=13)
    mfcc_spread: list[float] = Field(min_length=13, max_length=13)


class Section(Model):
    start: float
    end: float
    group: int = Field(ge=0, description="Sections with the same group sound alike")
    energy: Unit
    chroma: list[Unit] = Field(min_length=12, max_length=12)


class Structure(Model):
    sections: list[Section] = Field(min_length=1)
    peak: int = Field(ge=0, description="Index of the most intense section")
    peak_repeats: bool = Field(description="True when the peak returns, as a chorus does")


class Stems(Model):
    harmonic: Unit
    percussive: Unit


class Curves(Model):
    """Evenly spaced measurements along the track, each from 0 to 1."""

    step: float = Field(gt=0, description="Seconds between values")
    energy: list[Unit]
    onset: list[Unit]
    low: list[Unit]
    percussive: list[Unit]
    brightness: list[Unit]
    roughness: list[Unit]
    tension: list[Unit]
    pitch: list[Annotated[int, Field(ge=0, le=11)]]
    pitch_clarity: list[Unit]


class Analysis(Model):
    analysis_version: int
    source: Source
    rhythm: Rhythm
    harmony: Harmony
    timbre: Timbre
    structure: Structure
    stems: Stems
    curves: Curves
    fingerprint: list[float] = Field(min_length=40, max_length=40)


class Health(Model):
    ok: bool
    analysis_version: int
