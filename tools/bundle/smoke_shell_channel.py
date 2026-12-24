"""Release smoke: the frozen sidecar as the desktop shell runs it.

``python tools/bundle/smoke_shell_channel.py <server command...>``

Starts the server with ``--shell-channel stdio`` on an explicit port, waits for
``/api/health``, closes its stdin (what a shell that died looks like) and
requires a clean exit. Stdlib only.
"""

from __future__ import annotations

import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

START_S = 90.0
# The server's own exit watchdog is 5 s.
EXIT_S = 30.0


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _wait_healthy(proc: subprocess.Popen[bytes], port: int) -> None:
    url = f"http://127.0.0.1:{port}/api/health"
    deadline = time.monotonic() + START_S
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            sys.exit(f"the server exited during start-up (code {proc.returncode})")
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if json.load(response).get("app") == "quantized":
                    return
        except OSError:
            pass
        time.sleep(0.2)
    sys.exit(f"the server never answered {url}")


def main(command: list[str]) -> None:
    if not command:
        sys.exit("usage: smoke_shell_channel.py <server command...>")
    port = _free_port()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as config:
        env = dict(os.environ, QZ_API_TOKEN=secrets.token_hex(32), QZ_CONFIG_DIR=config)
        env.pop("QZ_AUTO_SHUTDOWN", None)
        proc = subprocess.Popen(
            [*command, "--no-browser", "--shell-channel", "stdio", "--port", str(port)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env=env,
        )
        assert proc.stdin is not None and proc.stdout is not None
        output: list[bytes] = []
        stream = proc.stdout
        drain = threading.Thread(target=lambda: output.append(stream.read()), daemon=True)
        drain.start()
        try:
            _wait_healthy(proc, port)
            proc.stdin.close()
            try:
                code = proc.wait(timeout=EXIT_S)
            except subprocess.TimeoutExpired:
                sys.exit(f"the server was still running {EXIT_S:.0f} s after its stdin closed")
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
        drain.join(timeout=EXIT_S)
        if code != 0:
            sys.exit(f"the server exited with code {code}")
        # No dialog was asked for, so the protocol pipe must be silent.
        if b"".join(output):
            sys.exit("the server wrote to the protocol pipe")
    print("shell-channel sidecar: healthy, then exited cleanly when its stdin closed")


if __name__ == "__main__":
    main(sys.argv[1:])
