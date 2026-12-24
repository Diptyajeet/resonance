"""The worker against a small stand-in for the web app."""

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from resonance_audio import ANALYSIS_VERSION, worker
from resonance_audio.decode import sha256
from resonance_audio.schema import Analysis
from resonance_audio.seed import FOLDER

TRACK = FOLDER / "slow-glass.mp3"
JOB = {"jobId": "job", "attemptId": "attempt", "lease": 0.3}


class WebApp:
    def __init__(self) -> None:
        self.reports: list[dict] = []
        self.file = TRACK.read_bytes()
        self.known: set[str] = set()
        self.lost = False
        self.key_told = threading.Event()
        app = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(app.file)

            def do_POST(self) -> None:
                body = json.loads(self.rfile.read(int(self.headers["content-length"])))
                assert self.headers["authorization"] == "Bearer token"
                app.reports.append(body)
                if "key" in body.get("facts", {}):
                    app.key_told.set()
                self.send_response(409 if app.lost else 200)
                self.end_headers()
                answer = {"ok": True}
                if body["kind"] == "identify":
                    answer = {"reused": body["sha256"] in app.known}
                self.wfile.write(json.dumps(answer).encode())

            def log_message(self, *_: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def work(self) -> None:
        worker.work(worker.Client(self.url, "token"), {**JOB, "file": f"{self.url}/file"})

    def result(self) -> dict:
        """The last report that is not a beat. One beat can still be on its way at the end."""
        return next(report for report in reversed(self.reports) if report["kind"] != "beat")

    def kinds(self) -> list[str]:
        return [report["kind"] for report in self.reports]


@pytest.fixture
def web():
    app = WebApp()
    yield app
    app.server.shutdown()


def test_measures_a_track_and_reports_what_it_finds(web, monkeypatch):
    measure = worker.analyse_file

    def analyse_file(*given):
        found = measure(*given)
        # On a busy computer the job could end before the beat with the key has left.
        assert web.key_told.wait(20)
        return found

    monkeypatch.setattr(worker, "analyse_file", analyse_file)
    web.work()
    last = web.result()
    assert last["kind"] == "finish"
    analysis = Analysis.model_validate(last["analysis"])
    assert analysis.source.sha256 == sha256(TRACK)
    keys = {report["facts"].get("key") for report in web.reports if report["kind"] == "beat"}
    assert keys - {None} == {analysis.harmony.key.label}
    assert all(report["attemptId"] == "attempt" for report in web.reports)


def test_skips_a_file_that_was_measured_before(web):
    web.known.add(sha256(TRACK))
    web.work()
    assert "finish" not in web.kinds()
    identify = next(report for report in web.reports if report["kind"] == "identify")
    assert identify["version"] == ANALYSIS_VERSION


def test_a_bad_file_is_the_files_fault(web):
    web.file = b"this is not music"
    web.work()
    assert web.result()["fault"] == "file"
    assert "could not be read" in web.result()["error"]


def test_a_fault_of_ours_can_be_tried_again(web, monkeypatch):
    def broken(*_: object) -> None:
        raise MemoryError("full")

    monkeypatch.setattr(worker, "analyse_file", broken)
    web.work()
    assert web.result()["fault"] == "service"


def test_stops_without_a_result_when_another_worker_has_the_job(web):
    web.lost = True
    web.work()
    assert "finish" not in web.kinds()


def test_the_warm_up_is_valid_music():
    worker.warm_up()
