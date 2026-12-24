"""Server-side timings of the everyday journeys, through the real app.

A manual measurement CLI, NOT a pytest. Data is generated on demand under
``--data-dir`` (default ``tools/baselines/out``, gitignored) and every request
goes through ``TestClient`` against the real ``create_app()``, so the time
includes validation, calc and response encoding (no socket).

Usage::

    uv run python tools/baselines/journeys.py                  # everything
    uv run python tools/baselines/journeys.py --only fit,csv   # by name substring
    uv run python tools/baselines/journeys.py --profile csv    # + cProfile top 25
    uv run python tools/baselines/journeys.py --quick          # skip 1e6 / 5e6

The browser half is ``tools/bench/journeys.mjs``.
"""

from __future__ import annotations

import argparse
import cProfile
import json
import os
import pstats
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
TOKEN = "journeys-benchmark-token-0123456789abcdef"
os.environ["QZ_API_TOKEN"] = TOKEN

CSV_SIZES = {  # name -> (rows, columns incl. x)
    "csv_1e3x2": (1_000, 2),
    "csv_1e5x8": (100_000, 8),
    "csv_1e5x50": (100_000, 50),
    "csv_1e6x8": (1_000_000, 8),
    "csv_5e6x2": (5_000_000, 2),
}
XLSX_SIZES = {"xlsx_1e4x8": (10_000, 8), "xlsx_1e5x8": (100_000, 8)}


def _matrix(rows: int, cols: int) -> np.ndarray:
    rng = np.random.default_rng(rows + cols)
    x = np.linspace(0.0, 100.0, rows)
    peak = 5.0 * np.exp(-((x - 50.0) ** 2) / 20.0)
    ys = [peak + 0.01 * i * x + 0.05 * rng.standard_normal(rows) for i in range(1, cols)]
    return np.column_stack([x, *ys])


def csv_file(data_dir: Path, name: str, rows: int, cols: int) -> Path:
    path = data_dir / f"{name}.csv"
    if not path.exists():
        header = ",".join(["x (s)", *(f"y{i} (V)" for i in range(1, cols))])
        with path.open("w", newline="") as fh:
            fh.write(header + "\n")
            np.savetxt(fh, _matrix(rows, cols), delimiter=",", fmt="%.6g")
    return path


def xlsx_file(data_dir: Path, name: str, rows: int, cols: int) -> Path:
    path = data_dir / f"{name}.xlsx"
    if not path.exists():
        import openpyxl

        # Not write-only: that leaves out the <dimension> tag Excel writes.
        book = openpyxl.Workbook()
        sheet = book.active
        sheet.append(["x (s)", *(f"y{i} (V)" for i in range(1, cols))])
        for row in _matrix(rows, cols).tolist():
            sheet.append(row)
        book.save(path)
    return path


def dataset(rows: int, cols: int) -> dict[str, Any]:
    m = _matrix(rows, cols)
    return {
        "time": m[:, 0].tolist(),
        "values": m[:, 1:].tolist(),
        "labels": [f"y{i}" for i in range(1, cols)],
        "units": ["V"] * (cols - 1),
        "metadata": {},
    }


def _columns(ds: dict[str, Any]) -> list[dict[str, Any]]:
    cols = [{"name": "x", "cells": ds["time"]}]
    columns = zip(*ds["values"], strict=True)
    cols += [{"name": n, "cells": list(v)} for n, v in zip(ds["labels"], columns, strict=True)]
    return cols


def _journeys(data_dir: Path, quick: bool) -> Iterator[tuple[str, Callable[[Any], int]]]:
    """``(name, run(client) -> response bytes)``; setup happens before the yield."""

    def post(url: str, body: bytes, headers: dict[str, str] | None = None) -> Any:
        hdrs = {"Content-Type": "application/json", **(headers or {})}

        def run(client: Any) -> int:
            r = client.post(url, content=body, headers=hdrs)
            if r.status_code != 200:
                raise RuntimeError(f"{url}: {r.status_code} {r.text[:300]}")
            return len(r.content)

        return run

    def upload(path: Path, url: str = "/api/parsers/upload") -> Callable[[Any], int]:
        blob = path.read_bytes()

        def run(client: Any) -> int:
            r = client.post(url, files={"file": (path.name, blob)})
            if r.status_code != 200:
                raise RuntimeError(f"{url}: {r.status_code} {r.text[:300]}")
            return len(r.content)

        return run

    big = ("csv_1e6x8", "csv_5e6x2")
    for name, (rows, cols) in CSV_SIZES.items():
        if not (quick and name in big):
            yield f"upload_{name}", upload(csv_file(data_dir, name, rows, cols))
    for name, (rows, cols) in XLSX_SIZES.items():
        yield f"upload_{name}", upload(xlsx_file(data_dir, name, rows, cols))
    text = csv_file(data_dir, "csv_1e5x8", *CSV_SIZES["csv_1e5x8"]).read_text()
    wizard = json.dumps({"text": text}).encode()
    yield "wizard_guess_1e5", post("/api/import/guess", wizard)
    yield "wizard_preview_1e5", post("/api/import/preview", wizard)

    small = [csv_file(data_dir, f"small_{i:03d}", 200 + i, 3) for i in range(200)]
    runs = [upload(p) for p in small]
    yield "upload_200_small", lambda client: sum(run(client) for run in runs)

    sizes = [(100_000, 8)] if quick else [(100_000, 8), (1_000_000, 8)]
    for rows, cols in sizes:
        tag = f"{rows:.0e}".replace("+0", "")
        ds = dataset(rows, cols)
        body = json.dumps({"dataset": ds}).encode()
        x, y = ds["time"], [r[0] for r in ds["values"]]
        xy = {"x": x, "y": y}

        def j(payload: dict[str, Any]) -> bytes:
            return json.dumps(payload).encode()

        yield f"plot_full_{tag}", post("/api/plot/series", body)
        yield f"plot_dec_{tag}", post(
            "/api/plot/series", j({"dataset": ds, "decimate_width": 2000})
        )
        yield f"corrections_{tag}", post(
            "/api/corrections/apply", j({"dataset": ds, "params": {"yOff": 1.0, "bgSlope": 0.1}})
        )
        yield f"sigop_smooth_{tag}", post(
            "/api/transform/sigop", j({"dataset": ds, "method": "median", "channels": [0]})
        )
        yield f"baseline_snip_{tag}", post("/api/baseline/estimate", j(xy))
        yield f"fft_{tag}", post("/api/spectral/fft", j(xy))
        yield f"fit_gauss_{tag}", post("/api/fitting/fit", j({"model": "Gaussian", **xy}))
        yield f"peaks_find_{tag}", post("/api/peaks/find", j(xy))
        yield f"stats_desc_{tag}", post("/api/stats/descriptive", j({"x": y}))
        for fmt in ("svg", "pdf", "png"):
            yield f"export_{fmt}_{tag}", post("/api/export/figure", j({"dataset": ds, "fmt": fmt}))
        yield f"export_xlsx_{tag}", post(
            "/api/export/worksheet",
            j({"fmt": "xlsx", "sheets": [{"columns": _columns(ds)}]}),
        )


def startup_seconds() -> float:
    code = (
        "import time;t=time.perf_counter();from quantized.app import create_app;"
        "create_app();print(time.perf_counter()-t)"
    )
    out = [
        float(subprocess.run([sys.executable, "-c", code], capture_output=True, text=True).stdout)
        for _ in range(3)
    ]
    return min(out)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=HERE / "out")
    parser.add_argument("--only", default="", help="comma list of name substrings")
    parser.add_argument("--profile", default="", help="cProfile journeys matching this")
    parser.add_argument("--repeat", type=int, default=1, help="best of N")
    parser.add_argument("--quick", action="store_true")
    args = parser.parse_args()
    args.data_dir.mkdir(parents=True, exist_ok=True)
    wanted = [w for w in (args.only or args.profile).split(",") if w]

    from fastapi.testclient import TestClient

    from quantized.app import create_app
    from quantized.auth import TOKEN_HEADER

    if not wanted:
        print(f"{'server_startup':<28}{startup_seconds():9.3f} s", flush=True)
    app = create_app()
    with TestClient(app, base_url="http://127.0.0.1", headers={TOKEN_HEADER: TOKEN}) as client:
        for name, run in _journeys(args.data_dir, args.quick):
            if wanted and not any(w in name for w in wanted):
                continue
            profiler = cProfile.Profile() if args.profile else None
            best = float("inf")
            size = 0
            try:
                for _ in range(args.repeat):
                    if profiler:
                        # cProfile is per thread: the routes run in a worker.
                        _profile_workers(profiler)
                    start = time.perf_counter()
                    size = run(client)
                    best = min(best, time.perf_counter() - start)
            except Exception as exc:  # noqa: BLE001 (report and go on)
                print(f"{name:<28}  FAILED {exc}", flush=True)
                continue
            print(f"{name:<28}{best:9.3f} s {size / 1e6:9.2f} MB", flush=True)
            if profiler:
                pstats.Stats(profiler).sort_stats("tottime").print_stats(25)


def _profile_workers(profiler: cProfile.Profile) -> None:
    """Run every threadpool call of the app under ``profiler``."""
    import anyio.to_thread
    import starlette.concurrency

    original = getattr(anyio.to_thread, "_qz_original", anyio.to_thread.run_sync)
    anyio.to_thread._qz_original = original  # type: ignore[attr-defined]

    async def run_sync(func: Any, *args: Any, **kwargs: Any) -> Any:
        def profiled() -> Any:
            return profiler.runcall(func, *args)

        return await original(profiled, **kwargs)

    anyio.to_thread.run_sync = run_sync  # type: ignore[assignment]
    starlette.concurrency.anyio.to_thread.run_sync = run_sync  # type: ignore[assignment]


if __name__ == "__main__":
    main()
