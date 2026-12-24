"""Asks the web app for tracks to measure, one at a time. It never touches the database.

While it works, a second thread reports progress, which also keeps the job reserved. If this
process dies, the reports stop and the web app gives the job to another worker.
"""

from __future__ import annotations

import json
import logging
import os
import platform
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

from . import ANALYSIS_VERSION
from .analyse import analyse_file, analyse_samples
from .decode import MAX_BYTES, RATE, TrackError, sha256
from .schema import Harmony, Rhythm

log = logging.getLogger("resonance.worker")

IDLE_SECONDS = 1.0
LONGEST_PAUSE = 30.0


class LostError(Exception):
    """Another worker has the job now, so this result is no longer wanted."""


class Client:
    def __init__(self, url: str, token: str) -> None:
        self.url = url.rstrip("/")
        self.token = token

    def post(self, path: str, body: dict) -> dict | None:
        request = urllib.request.Request(
            f"{self.url}/api/worker/{path}",
            data=json.dumps(body, allow_nan=False).encode(),
            headers={
                "authorization": f"Bearer {self.token}",
                "content-type": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as answer:
                text = answer.read()
                return json.loads(text) if text else None
        except urllib.error.HTTPError as error:
            if error.code == 409:
                raise LostError from error
            raise

    def fetch(self, url: str, path: Path) -> None:
        with urllib.request.urlopen(url, timeout=60) as answer, path.open("wb") as file:
            size = 0
            while block := answer.read(1 << 20):
                size += len(block)
                if size > MAX_BYTES:
                    raise TrackError("The file is larger than 40 MB.")
                file.write(block)


class Reporter:
    """Sends the latest progress a few times in each lease, from its own thread."""

    def __init__(self, client: Client, job: dict) -> None:
        self.client = client
        self.path = f"jobs/{job['jobId']}"
        self.attempt = {"attemptId": job["attemptId"]}
        self.every = job["lease"] / 3
        self.stage = "fetch"
        self.progress = 0.0
        self.facts: dict[str, str] = {}
        self.lost = threading.Event()
        self.over = threading.Event()
        self.news = threading.Event()
        self.thread = threading.Thread(target=self._run, daemon=True)

    def __enter__(self) -> Reporter:
        self.thread.start()
        return self

    def __exit__(self, *_: object) -> None:
        self.over.set()
        self.news.set()
        self.thread.join()

    def say(self, kind: str, **body: object) -> dict | None:
        return self.client.post(self.path, {"kind": kind, **self.attempt, **body})

    def __call__(self, stage: str, done: float, found: object = None) -> None:
        if self.lost.is_set():
            raise LostError
        if isinstance(found, Rhythm):
            self.facts["tempo"] = f"{found.tempo} BPM" if found.clear else "Pulse unclear"
        if isinstance(found, Harmony):
            self.facts["key"] = found.key.label
        changed = stage != self.stage or done - self.progress >= 0.05
        self.stage, self.progress = stage, min(1.0, done)
        if changed:
            self.news.set()

    def _run(self) -> None:
        while not self.over.is_set():
            self.news.clear()
            try:
                self.say("beat", stage=self.stage, progress=self.progress, facts=dict(self.facts))
            except LostError:
                self.lost.set()
                return
            except OSError as error:
                # The lease outlives a short break in the connection.
                log.warning("Progress was not delivered: %s", error)
            self.news.wait(self.every)


def work(client: Client, job: dict) -> None:
    with tempfile.TemporaryDirectory() as folder, Reporter(client, job) as reporter:
        try:
            path = Path(folder) / "track"
            client.fetch(job["file"], path)
            answer = reporter.say("identify", sha256=sha256(path), version=ANALYSIS_VERSION)
            if answer and answer["reused"]:
                return
            analysis = analyse_file(path, reporter)
            reporter.say("finish", analysis=analysis.model_dump(mode="json"))
        except LostError:
            log.warning("Job %s went to another worker.", job["jobId"])
        except TrackError as error:
            reporter.say("fail", fault="file", error=str(error))
        except Exception as error:
            log.exception("Job %s failed.", job["jobId"])
            reporter.say("fail", fault="service", error=f"{type(error).__name__}: {error}"[:500])


def warm_up() -> None:
    """Measures a few seconds of clicks. The libraries load parts of themselves on first use,
    which can take most of a minute and should not happen inside somebody's job."""
    time = np.arange(RATE * 6) / RATE
    clicks = np.sin(2 * np.pi * 220 * time) * np.exp(-12 * (time % 0.5))
    analyse_samples(clicks.astype(np.float32), "0" * 64)


def run(client: Client, stop: threading.Event) -> None:
    warm_up()
    name = f"{platform.node()}/{os.getpid()}"
    pause = IDLE_SECONDS
    while not stop.is_set():
        try:
            job = client.post("claim", {"worker": name})
            pause = IDLE_SECONDS
            if job:
                log.info("Measuring %s", job["jobId"])
                work(client, job)
                continue
        except (OSError, LostError) as error:
            # The web app may still be starting, or be away for a moment.
            log.info("The web app did not answer: %s", error)
            pause = min(pause * 2, LONGEST_PAUSE)
        stop.wait(pause)


def start() -> threading.Event | None:
    """Starts working in the background if the web app's address and token are set."""
    url, token = os.environ.get("WEB_URL"), os.environ.get("WORKER_TOKEN")
    if not url or not token:
        return None
    stop = threading.Event()
    threading.Thread(target=run, args=(Client(url, token), stop), daemon=True).start()
    return stop


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    run(Client(os.environ["WEB_URL"], os.environ["WORKER_TOKEN"]), threading.Event())
