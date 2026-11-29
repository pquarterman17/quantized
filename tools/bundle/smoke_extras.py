"""Smoke-test the analysis extras in a RUNNING frozen sidecar.

``release.yml`` starts ``qz-server`` and then runs this script against it. It
drives one real method from each analysis extra through the HTTP API, so a
sidecar frozen without a package (or without its data files) fails the release
instead of shipping an installed app that answers "not available":

    stats     GLM (statsmodels), ADF + ARIMA (statsmodels.tsa), Kaplan-Meier
              (lifelines)
    wavelets  discrete wavelet transform (pywt)
    bumps     the amoeba fit engine (bumps)
    office    a Word and a PowerPoint report (python-docx / python-pptx, whose
              default templates are package data)

Usage: ``python tools/bundle/smoke_extras.py <base-url> <api-token>``. Stdlib
only, so it runs on every release runner with whatever ``python`` is on PATH.
Exit status 0 when every check passes, 1 otherwise (each failure is printed).
"""

from __future__ import annotations

import json
import math
import sys
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from io import BytesIO
from typing import Any


class Client:
    def __init__(self, base: str, token: str) -> None:
        self.base = base.rstrip("/")
        self.headers = {"X-Quantized-Token": token, "Content-Type": "application/json"}

    def post(self, path: str, body: dict[str, Any]) -> tuple[int, bytes]:
        req = urllib.request.Request(
            self.base + path, data=json.dumps(body).encode(), headers=self.headers
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as err:
            return err.code, err.read()

    def post_json(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        status, raw = self.post(path, body)
        if status != 200:
            raise AssertionError(f"POST {path} -> {status}: {raw[:300].decode(errors='replace')}")
        out = json.loads(raw)
        assert isinstance(out, dict)
        return out


def _series(n: int = 60) -> list[float]:
    return [math.sin(i / 4.0) + 0.05 * ((i * 7) % 5) for i in range(n)]


def glm(c: Client) -> str:
    x = [float(i) for i in range(20)]
    y = [float(v) for v in (0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1)]
    out = c.post_json("/api/stats/glm-logistic", {"predictors": [x], "y": y})
    assert out, "empty GLM result"
    return "GLM (statsmodels)"


def survival(c: Client) -> str:
    t = [float(v) for v in (5, 6, 6, 2, 4, 4, 8, 9, 3, 7)]
    e = [float(v) for v in (1, 0, 1, 1, 1, 0, 1, 1, 0, 1)]
    out = c.post_json("/api/stats/kaplan-meier", {"time": t, "event": e})
    assert out, "empty Kaplan-Meier result"
    return "Kaplan-Meier (lifelines)"


def timeseries(c: Client) -> str:
    c.post_json("/api/timeseries/stationarity", {"y": _series(), "tests": "adf"})
    c.post_json("/api/timeseries/arima", {"y": _series(), "p": 1, "d": 0, "q": 0, "steps": 3})
    return "ADF + ARIMA (statsmodels.tsa)"


def wavelets(c: Client) -> str:
    y = _series(256)
    ds = {
        "time": [float(i) for i in range(len(y))],
        "values": [[v] for v in y],
        "labels": ["a"],
        "units": ["V"],
        "metadata": {"xUnit": "s"},
    }
    body = {"dataset": ds, "method": "dwt", "channels": [0], "args": {"level": 3}}
    c.post_json("/api/transform/sigop", body)
    return "DWT (pywt)"


def bumps(c: Client) -> str:
    x = [i / 10.0 - 5.0 for i in range(101)]
    y = [2.0 * math.exp(-((v - 0.5) ** 2) / (2 * 1.2**2)) for v in x]
    out = c.post_json(
        "/api/fitting/bumps",
        {
            "model": "Gaussian",
            "x": x,
            "y": y,
            "dy": [0.02] * len(x),
            "p0": [1.0, 0.0, 1.0],
            "lower": [0.0, -5.0, 0.01],
            "upper": [10.0, 5.0, 10.0],
            "engine": "amoeba",
        },
    )
    amp = out["popt"][0]
    assert abs(amp - 2.0) < 0.05, f"bumps amplitude {amp}, expected 2.0"
    return "amoeba fit (bumps)"


def office(c: Client) -> str:
    emitted = c.post_json(
        "/api/report/emit",
        {
            "kind": "stats_table",
            "records": [{"name": "a", "mean": 1.5}, {"name": "b", "mean": 2.5}],
        },
    )
    for fmt, member in (("docx", "word/document.xml"), ("pptx", "ppt/presentation.xml")):
        status, raw = c.post(
            "/api/report/export", {"report": emitted["report"], "format": fmt, "filename": "smoke"}
        )
        assert status == 200, f"{fmt} export -> {status}: {raw[:300].decode(errors='replace')}"
        with zipfile.ZipFile(BytesIO(raw)) as z:
            assert member in z.namelist(), f"{fmt} export has no {member}"
    return "Word + PowerPoint report (python-docx, python-pptx)"


CHECKS: list[Callable[[Client], str]] = [glm, survival, timeseries, wavelets, bumps, office]


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__)
        return 2
    client = Client(argv[1], argv[2])
    failures = 0
    for check in CHECKS:
        try:
            print(f"ok    {check(client)}")
        except Exception as exc:  # report every extra, not just the first
            failures += 1
            print(f"FAIL  {check.__name__}: {exc}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
