"""HTTP surface of the audio service. Its OpenAPI schema is the contract with the web app."""

from __future__ import annotations

import logging
import tempfile
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from . import ANALYSIS_VERSION
from .analyse import analyse_file
from .decode import MAX_BYTES, TrackError
from .schema import Analysis, Health
from .worker import start

logging.basicConfig(level=logging.INFO, format="%(message)s")


@asynccontextmanager
async def _work_in_background(_: FastAPI) -> AsyncIterator[None]:
    stop = start()
    yield
    if stop:
        stop.set()


app = FastAPI(title="Resonance audio", version=str(ANALYSIS_VERSION), lifespan=_work_in_background)


@app.get("/health")
def health() -> Health:
    return Health(ok=True, analysis_version=ANALYSIS_VERSION)


@app.post(
    "/analyse",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"type": "string"}}},
        }
    },
)
async def analyse(request: Request) -> Analysis:
    """Analyses the raw bytes of one track. For local use; the service listens on localhost."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "track"
        size = 0
        with path.open("wb") as file:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "The file is larger than 40 MB.")
                file.write(chunk)
        try:
            return await run_in_threadpool(analyse_file, path)
        except TrackError as error:
            raise HTTPException(422, str(error)) from error
