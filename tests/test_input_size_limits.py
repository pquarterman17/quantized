"""Size limits on request inputs: each refuses just over and accepts just under."""

from __future__ import annotations

import itertools
import re
import threading
import time
import weakref
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from quantized import csv_safe
from quantized.app import app
from quantized.calc.errors import compile_expression
from quantized.calc.figure_hitmap import collect_facet_map, collect_map
from quantized.calc.fit_equation import parse_equation
from quantized.calc.map_imgfilt import image_filter
from quantized.calc.map_ops import MapGrid
from quantized.io.base import split_trailing_unit
from quantized.jobs import JobStore
from quantized.routes import _originjob
from quantized.routes.aggregate import ConfidenceBandRequest
from quantized.routes.baseline import (
    ALSRequest,
    ModPolyRequest,
    ShirleyRequest,
    XrdLowAngleRequest,
)
from quantized.routes.export_figures_aux import CornerFigureRequest
from quantized.routes.export_multivar import SplomFigureRequest
from quantized.routes.export_statplots import StatplotFigureRequest
from quantized.routes.fitting import FindXYRequest
from quantized.routes.spectral import SpectralWorkbenchRequest
from quantized.routes.statplots import HistogramRequest

client = TestClient(app)


def _rejects(model: type[BaseModel], **values: Any) -> set[str]:
    """The fields of ``model`` that refuse ``values`` (missing ones aside)."""
    try:
        model.model_validate(values)
    except ValidationError as exc:
        return {str(e["loc"][0]) for e in exc.errors() if e["loc"] and e["type"] != "missing"}
    return set()


@pytest.mark.parametrize(
    ("model", "field", "good", "bad"),
    [
        (ConfidenceBandRequest, "n_points", 500_000, 500_001),
        (FindXYRequest, "grid_points", 1_000_000, 1_000_001),
        (FindXYRequest, "grid_points", 2, 1),
        (SpectralWorkbenchRequest, "zero_pad", 2**22, 2**22 + 1),
        (ALSRequest, "max_iter", 10_000, 10_001),
        (ModPolyRequest, "max_iter", 10_000, 10_001),
        (ShirleyRequest, "max_iter", 10_000, 10_001),
        (XrdLowAngleRequest, "max_iter", 10_000, 10_001),
        (StatplotFigureRequest, "bins", 10_000, 10_001),
        (SplomFigureRequest, "bins", 10_000, 10_001),
        (CornerFigureRequest, "bins", 10_000, 10_001),
        (HistogramRequest, "bins", 100_000, 100_001),
    ],
)
def test_request_field_limit(model: type[BaseModel], field: str, good: int, bad: int) -> None:
    assert field not in _rejects(model, **{field: good})
    assert field in _rejects(model, **{field: bad})


def _grid(n: int = 8) -> MapGrid:
    z = np.arange(n * n, dtype=float).reshape(n, n)
    return MapGrid(
        x=np.arange(n, dtype=float), y=np.arange(n, dtype=float), z=z,
        x_label="x", x_unit="", y_label="y", y_unit="", z_unit="", metadata={},
    )


@pytest.mark.parametrize(
    ("kind", "kwargs", "ok"),
    [
        ("median", {"size": 201}, True),
        ("median", {"size": 401}, True),  # 82 MB of working memory on an 8 x 8 map
        ("median", {"size": 1201}, False),  # over 512 MB
        ("uniform", {"size": 201}, True),
        ("uniform", {"size": 202}, False),  # twice the side, never below 201
        ("gaussian", {"sigma": 1000.0}, True),
        ("gaussian", {"sigma": 1000.5}, False),
    ],
)
def test_map_filter_window_limit(kind: str, kwargs: dict[str, Any], ok: bool) -> None:
    if ok:
        image_filter(_grid(), kind, **kwargs)
    else:
        with pytest.raises(ValueError, match="at most|too much time or memory"):
            image_filter(_grid(), kind, **kwargs)


def test_uniform_window_cap_follows_the_map() -> None:
    """The mean filter's cost does not grow with the window: a wide background
    window on a large map is allowed, checked against a direct mean."""
    g = _grid(300)
    out, _ = image_filter(g, "uniform", size=255)
    assert out.z[150, 150] == pytest.approx(g.z[23:278, 23:278].mean())
    with pytest.raises(ValueError, match="at most 600"):
        image_filter(g, "uniform", size=601)


@pytest.mark.parametrize(
    ("side", "size"),
    [(1024, 63),  # 4.16e9 window-pixel comparisons
     (256, 101)],  # 101^4 x 8 bytes = 832 MB of working memory
)
def test_median_window_is_bounded_by_its_cost(
    side: int, size: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("scipy.ndimage.median_filter", lambda *a, **k: pytest.fail("ran"))
    with pytest.raises(ValueError, match="smaller window, reduce or crop"):
        image_filter(_grid(side), "median", size=size)


@pytest.mark.parametrize(("side", "size"), [(1024, 61), (256, 89), (64, 125)])
def test_affordable_median_windows_run(
    side: int, size: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("scipy.ndimage.median_filter", lambda z, **k: z)
    image_filter(_grid(side), "median", size=size)


class _Drawn(Exception):
    pass


class _Fig:
    def __init__(self, width: float) -> None:
        self.width = width

    def get_size_inches(self) -> tuple[float, float]:
        return self.width, 200.0

    def __getattr__(self, name: str) -> Any:  # any other step works on the figure
        raise _Drawn


@pytest.mark.parametrize("facet", [False, True])
def test_hitmap_refuses_an_oversized_raster_before_drawing(facet: bool) -> None:
    def run(width: float) -> None:
        if facet:
            collect_facet_map(_Fig(width), [], dpi=100, x_scale="linear", y_scale="linear")
        else:
            collect_map(
                _Fig(width), SimpleNamespace(texts=[], lines=[], patches=[]),
                series_artists=[], dpi=100,
                x_scale="linear", y_scale="linear",
            )

    with pytest.raises(_Drawn):  # 200 x 200 in at 100 dpi is exactly the limit
        run(200.0)
    with pytest.raises(ValueError, match="megapixels.*or export PDF/SVG"):
        run(200.1)


@pytest.mark.parametrize("facets", [False, True])
def test_hitmap_route_refuses_before_building_the_figure(
    facets: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    def no_figure(**_kw: Any) -> None:
        raise AssertionError("a figure was built")

    monkeypatch.setattr("quantized.calc.figure.new_figure", no_figure)
    monkeypatch.setattr("quantized.calc.figure_facets_map.new_figure", no_figure)
    body: dict[str, Any] = {
        "dataset": {"time": [1, 2, 3], "values": [[1], [2], [3]], "labels": ["y"],
                    "units": [""], "metadata": {}},
        "width_in": 100, "height_in": 100, "dpi": 300,
    }
    if facets:
        body["facets"] = [{"label": "a", "x": [1, 2], "series": [{"label": "y", "y": [1, 2]}]}]
    r = client.post("/api/export/figure-hitmap", json=body)
    assert r.status_code == 422, r.text
    assert "megapixels" in r.text


def test_equation_length_limit() -> None:
    parse_equation("a*x+" + "1" * 1996)  # 2000 characters
    with pytest.raises(ValueError, match="too long"):
        parse_equation("a*x+" + "1" * 1997)


def test_error_propagation_limit_counts_what_was_typed() -> None:
    # 1999 characters; the internal placeholders make the parsed text much longer.
    compile_expression("+".join("a" * 1000), ["a"])
    with pytest.raises(ValueError, match="2000"):
        compile_expression("+".join("a" * 1001), ["a"])


def _blocked_store() -> tuple[JobStore, threading.Event]:
    store, gate, started = JobStore(max_workers=1), threading.Event(), threading.Event()

    def block(_p: Any, _a: Any) -> None:
        started.set()
        gate.wait(10)

    store.submit(block)
    assert started.wait(10)
    return store, gate


def test_cancelling_a_queued_job_drops_its_callable() -> None:
    store, gate = _blocked_store()
    discarded: list[int] = []

    class Held:
        pass

    held = Held()
    ref = weakref.ref(held)
    job_id = store.submit(
        lambda _p, _a, keep=held: keep, on_discard=lambda: discarded.append(1)
    )
    del held
    job = store.cancel(job_id)
    store.cancel(job_id)
    assert job is not None and job.status == "cancelled"
    assert job.finished_at is not None
    assert ref() is None
    assert discarded == [1]
    gate.set()
    store.shutdown()


def test_a_job_that_runs_is_not_discarded() -> None:
    store = JobStore(max_workers=1)
    discarded: list[int] = []
    job_id = store.submit(lambda _p, _a: 1, on_discard=lambda: discarded.append(1))
    job = store.get(job_id)
    assert job is not None
    deadline = time.monotonic() + 10
    while job.status != "done" and time.monotonic() < deadline:
        time.sleep(0.01)
    store.cancel(job_id)
    store.shutdown()
    assert job.status == "done" and discarded == []


def test_cancelled_queued_import_releases_its_upload(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    store, gate = _blocked_store()
    # Fill the other lane too, so the import (interactive) stays queued.
    for _ in range(2):
        store.submit(lambda _p, _a: gate.wait(10), interactive=True)
    released: list[str] = []
    monkeypatch.setattr(_originjob, "jobs", store)
    monkeypatch.setattr(_originjob, "INLINE_WAIT_S", 0.0)
    monkeypatch.setattr(_originjob, "clear_in_flight", released.append)
    _originjob.origin_import_job_response(tmp_path / "a.opj", "tok")
    queued = [j["id"] for j in store.list() if j["status"] == "pending"]
    for job_id in queued:
        store.cancel(job_id)
    assert released == ["tok"]
    gate.set()
    store.shutdown()


_OLD_COMPLEX_PART = rf"(?:[0-9]+\.?[0-9]*|\.[0-9]+){csv_safe._EXP}"


def test_complex_literal_pattern_matches_what_it_did() -> None:
    old = re.compile(
        rf"[+-]? *{_OLD_COMPLEX_PART} *[+-] *(?:{_OLD_COMPLEX_PART})?[ij]"
        rf"|[+-]? *(?:{_OLD_COMPLEX_PART})?[ij]"
    )
    for n in range(7):
        for chars in itertools.product("1.+- ie", repeat=n):
            text = "".join(chars)
            assert bool(old.fullmatch(text)) == bool(csv_safe._COMPLEX.fullmatch(text)), text


def test_long_digit_cell_is_quick() -> None:
    start = time.perf_counter()
    assert csv_safe.neutralize_formula("-" + "1" * 30_000 + "x").startswith("'")
    assert time.perf_counter() - start < 2.0  # backstop: was quadratic


@pytest.mark.parametrize(("opener", "closer"), [("(", ")"), ("[", "]")])
def test_trailing_unit_split_matches_the_old_pattern(opener: str, closer: str) -> None:
    o, c = re.escape(opener), re.escape(closer)
    old = re.compile(rf"(.+?)\s*{o}([^{c}]+){c}\s*$")
    for n in range(8):
        for chars in itertools.product(["a", " ", "\n", opener, closer], repeat=n):
            text = "".join(chars)
            m = old.match(text)
            assert split_trailing_unit(text, opener, closer) == (m.groups() if m else None), repr(
                text
            )


def test_long_header_cell_is_quick() -> None:
    start = time.perf_counter()
    assert split_trailing_unit("a" + " " * 50_000 + "b") is None
    assert split_trailing_unit("a" + "(" * 50_000) is None
    assert split_trailing_unit("a" + "(" * 50_000 + ")") == ("a", "(" * 49_999)
    assert time.perf_counter() - start < 2.0


def _apply(metadata: str) -> Any:
    ds = (
        '{"time":[1,2],"values":[[1],[2]],"labels":["y"],"units":[""],"metadata":'
        + metadata + "}"
    )
    return client.post(
        "/api/corrections/apply",
        content='{"dataset":' + ds + "}",
        headers={"content-type": "application/json"},
    )


def _nested(depth: int) -> str:
    return '{"a":' * depth + "1" + "}" * depth


def test_metadata_depth_limit() -> None:
    assert _apply(_nested(90)).status_code == 200
    for depth in (101, 900):
        r = _apply(_nested(depth))
        assert r.status_code == 422, (depth, r.text[:200])
    assert _apply('{"a":' + "[" * 900 + "]" * 900 + "}").status_code == 422
    # Past the JSON decoder's own limit (about 1000 levels in Python 3.11) the refusal is a 400.
    unparsed = (400, '{"detail":"There was an error parsing the body"}')
    for deep in (_nested(2000), '{"a":' + "[" * 2000 + "]" * 2000 + "}"):
        r = _apply(deep)
        assert r.status_code == 422 or (r.status_code, r.text) == unparsed, r.text[:200]
