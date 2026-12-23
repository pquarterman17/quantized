"""A real ``python -m quantized --shell-channel stdio`` process, with this test
as the shell on the other end of its pipes.

No route opens a dialog yet, so a drop-in plugin drives the bridge inside the
sidecar. The same plugin tries every ordinary way of writing to stdout.
"""

from __future__ import annotations

import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized import desktop_project_lock as lockmod

TOKEN = "t" * 43
# Generous: a cold CI runner imports numpy, scipy and every router first.
START_S = 90.0
# The sidecar's own limit is EXIT_GRACE_S (5 s); this only catches a hang.
EXIT_S = 30.0

PLUGIN = """
import json, os, subprocess, sys, threading, time

print("noise from print", flush=True)
os.write(1, b"noise from os.write\\n")
subprocess.run([sys.executable, "-c", "print('noise from a child')"], check=True)

def _drive():
    while True:
        app = getattr(sys.modules.get("quantized.app"), "app", None)
        api = getattr(app.state, "desktop_bridge", None) if app else None
        if api is not None:
            break
        time.sleep(0.02)
    print("noise from a thread", flush=True)
    out = {"picked": api.pick_files()}
    saved = api.save_file_dialog("w.dwk")
    out["saved"] = saved
    out["lock"] = api.project_lock_acquire(saved["path"])["acquired"]
    tmp = os.environ["QZ_TEST_RESULT"] + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f)
    os.replace(tmp, os.environ["QZ_TEST_RESULT"])
    api.pick_directory()  # never answered: pending when the shell goes away

threading.Thread(target=_drive, daemon=True).start()
"""


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class Sidecar:
    def __init__(self, tmp_path: Path, *, plugin: bool = True) -> None:
        plugins = tmp_path / "config" / "plugins"
        plugins.mkdir(parents=True)
        if plugin:
            (plugins / "shell_probe.py").write_text(PLUGIN, encoding="utf-8")
        self.result = tmp_path / "result.json"
        self.port = _free_port()
        env = dict(
            os.environ,
            QZ_API_TOKEN=TOKEN,
            QZ_CONFIG_DIR=str(tmp_path / "config"),
            QZ_TEST_RESULT=str(self.result),
        )
        env.pop("QZ_AUTO_SHUTDOWN", None)
        self.log = tmp_path / "stderr.log"
        with self.log.open("wb") as err:
            self.proc = subprocess.Popen(
                [sys.executable, "-m", "quantized", "--shell-channel", "stdio"]
                + ["--port", str(self.port)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=err,
                cwd=tmp_path,
                env=env,
            )
        self.stdout: list[bytes] = []
        self._lines: queue.Queue[bytes] = queue.Queue()
        self._reader = threading.Thread(target=self._read, daemon=True)
        self._reader.start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            self.stdout.append(line)
            self._lines.put(line)

    def request(self) -> dict[str, Any]:
        try:
            line = self._lines.get(timeout=START_S)
        except queue.Empty:
            pytest.fail(f"no request from the sidecar:\n{self.log.read_text(errors='replace')}")
        message = json.loads(line)
        assert message["op"] == "dialog", message
        return message

    def send(self, message: dict[str, Any]) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(json.dumps(message, ensure_ascii=False).encode("utf-8") + b"\n")
        self.proc.stdin.flush()

    def wait_healthy(self) -> None:
        deadline = time.monotonic() + START_S
        url = f"http://127.0.0.1:{self.port}/api/health"
        while time.monotonic() < deadline:
            assert self.proc.poll() is None, self.log.read_text(errors="replace")
            try:
                with urllib.request.urlopen(url, timeout=1) as response:
                    assert json.load(response)["app"] == "quantized"
                    return
            except OSError:
                time.sleep(0.05)
        pytest.fail("the sidecar never answered /api/health")

    def wait_exit(self) -> int:
        code = self.proc.wait(timeout=EXIT_S)
        self._reader.join(timeout=EXIT_S)
        return code

    def kill(self) -> None:
        if self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait(timeout=EXIT_S)
        self._reader.join(timeout=EXIT_S)
        for stream in (self.proc.stdin, self.proc.stdout):
            if stream is not None:
                stream.close()


@pytest.fixture
def sidecar(tmp_path: Path) -> Iterator[Sidecar]:
    process = Sidecar(tmp_path)
    yield process
    process.kill()


@pytest.mark.parametrize("how", ["eof", "shutdown"])
def test_sidecar_speaks_only_protocol_and_exits_with_its_shell(
    sidecar: Sidecar, tmp_path: Path, how: str
) -> None:
    data = tmp_path / "donn\u00e9es \u00b5.csv"
    data.write_text("T,M\n1,2\n", encoding="utf-8")
    project = tmp_path / "proj\u00e9t.dwk"

    first = sidecar.request()
    assert (first["kind"], first["multiple"]) == ("open", True)
    sidecar.send({"id": first["id"], "paths": [str(data)]})
    second = sidecar.request()
    assert (second["kind"], second["filename"]) == ("save", "w.dwk")
    sidecar.send({"id": second["id"], "paths": [str(project)]})
    assert sidecar.request()["kind"] == "folder"  # left pending

    out = json.loads(sidecar.result.read_text(encoding="utf-8"))
    assert out["picked"] == {"paths": [os.path.realpath(data)]}
    assert out["saved"] == {"path": os.path.realpath(project)}
    assert out["lock"] is True
    held = os.path.realpath(project)
    assert isinstance(lockmod.read(held), lockmod.LockRecord)

    sidecar.wait_healthy()
    assert sidecar.proc.poll() is None
    if how == "eof":
        assert sidecar.proc.stdin is not None
        sidecar.proc.stdin.close()
    else:
        sidecar.send({"op": "shutdown"})
    assert sidecar.wait_exit() == 0, sidecar.log.read_text(errors="replace")

    assert not isinstance(lockmod.read(held), lockmod.LockRecord)  # released
    everything = b"".join(sidecar.stdout)
    assert len(sidecar.stdout) == 3, everything  # the three requests, nothing else
    assert TOKEN.encode() not in everything
    assert b"token=" not in everything and b"noise" not in everything


def test_sidecar_exits_when_the_shell_dies_during_startup(sidecar: Sidecar) -> None:
    assert sidecar.proc.stdin is not None
    sidecar.proc.stdin.close()
    assert sidecar.wait_exit() == 0, sidecar.log.read_text(errors="replace")
