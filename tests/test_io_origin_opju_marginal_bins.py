"""The marginal page's histogram bins (``opju_marginal_bins``, F-160): synthetic shapes that run
in CI, plus realdata anchors on the Origin 2026b specimens (``origin_specimens_w25``, skipped
when absent)."""

from __future__ import annotations

import os
import struct
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from quantized.calc.statplots_marginal import marginal_series
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project import opju_marginal_bins as mb
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

TAG = bytes.fromhex("7a11111103000100") + bytes([0x28, 0, 0, 0])


def _record(begin: float, end: float, width: float) -> bytes:
    return TAG + struct.pack("<3d", begin, end, width) + b"\x0a\x00\x00\x00" + bytes(12)


def _book(x: list[float], y: list[float]) -> Any:
    return SimpleNamespace(
        time=np.asarray(x), values=np.asarray([y]).T,
        metadata={"origin_book": "Book1", "x_column_name": "A", "origin_column_names": ["B"]},
    )


def _fig() -> dict[str, Any]:
    return {
        "name": "Graph1", "histogram_bins_not_decoded": "marginal",
        "curves": [{"book": "Book1", "x": "A", "y": "B", "plotType": "marginal"}],
    }


@pytest.fixture
def whole_file(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mb, "page_span", lambda b, name: (0, len(b)))


X = [-2.4, -1.0, 0.1, 1.9, 2.5]
Y = [-3.5, -1.0, 0.0, 2.0, 3.0]
GOOD = _record(-2.5, 2.5, 0.5) + b"..." + _record(-3.5, 3.0, 0.5)


def test_records_are_read_in_file_order() -> None:
    assert mb.strip_bin_records(GOOD, (0, len(GOOD))) == [(-2.5, 2.5, 0.5), (-3.5, 3.0, 0.5)]
    assert mb.strip_bin_records(GOOD, (0, 30)) == []  # a record cut by the span is not read


def test_proven_bins_replace_the_note_and_nothing_else(whole_file: None) -> None:
    out = mb.apply_marginal_bins([_fig()], GOOD, [_book(X, Y)])[0]
    assert out["bin_x"] == {"width": 0.5, "start": -2.5}
    assert out["bin_y"] == {"width": 0.5, "start": -3.5}
    assert "histogram_bins_not_decoded" not in out
    # the strips quantized draws from them are numpy's counts on Origin's own edges
    r = marginal_series(X, Y, kind="histogram", bin_x=out["bin_x"], bin_y=out["bin_y"])
    assert r["marginals"]["x"]["edges"] == pytest.approx(np.arange(-2.5, 2.51, 0.5))
    ex, ey = np.arange(-2.5, 2.51, 0.5), np.arange(-3.5, 3.01, 0.5)
    assert r["marginals"]["x"]["counts"] == np.histogram(X, bins=ex)[0].tolist()
    assert r["marginals"]["y"]["counts"] == np.histogram(Y, bins=ey)[0].tolist()


@pytest.mark.parametrize(
    "blob,why",
    [
        (_record(-2.5, 2.5, 0.5), "one record only"),
        (GOOD + _record(0, 1, 0.5), "three records"),
        (_record(-2.5, 2.5, 0.0) + _record(-3.5, 3.0, 0.5), "zero width"),
        (_record(-2.5, 2.5, 0.7) + _record(-3.5, 3.0, 0.5), "bins that do not tile"),
        (_record(2.5, -2.5, 0.5) + _record(-3.5, 3.0, 0.5), "end below begin"),
        (_record(-2.5, 2.5, float("nan")) + _record(-3.5, 3.0, 0.5), "not finite"),
        (_record(-2.5, 2.0, 0.5) + _record(-3.5, 3.0, 0.5), "data past the range"),
        (_record(-3.5, 3.0, 0.5) + _record(-2.5, 2.5, 0.5), "the records swapped"),
        (_record(-2.5, 3.0, 0.5) + _record(-3.5, 3.0, 0.5), "more bins than the data needs"),
    ],
)
def test_anything_unproven_keeps_the_note(whole_file: None, blob: bytes, why: str) -> None:
    out = mb.apply_marginal_bins([_fig()], blob, [_book(X, Y)])[0]
    assert out == _fig(), why


def test_other_figures_and_pages_are_untouched(whole_file: None) -> None:
    plain = {"name": "Graph2", "curves": [{"book": "Book1", "x": "A", "y": "B"}]}
    twin = [_fig(), {**_fig(), "layer": 2}]  # a page of two figures is not a folded marginal
    assert mb.apply_marginal_bins([plain], GOOD, [_book(X, Y)]) == [plain]
    assert mb.apply_marginal_bins(twin, GOOD, [_book(X, Y)]) == twin
    assert mb.apply_marginal_bins([_fig()], GOOD, []) == [_fig()]  # no book to check


# -- realdata anchors (Origin 2026b COM, wave 25 specimens, local only) --------------------------


def _specimen(name: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w25")
    path = root / name / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{name} specimen not present")
    return path


def _load(name: str) -> tuple[bytes, Any, list[dict[str, Any]]]:
    path = _specimen(name)
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    kept = drop_empty_library_books(books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", kept, primary=primary)
    return raw, primary, figs


@pytest.mark.realdata
def test_realdata_marginal_specimen_carries_its_bins() -> None:
    raw, primary, figs = _load("marginal")
    fig = next(f for f in figs if f.get("name") == "Graph1")
    assert fig["bin_x"] == {"width": 0.5, "start": -2.5}
    assert fig["bin_y"] == {"width": 0.5, "start": -3.5}
    assert "histogram_bins_not_decoded" not in fig
    assert "histogram_bins_not_decoded" not in fig["fidelity"]["omissions"]
    a = np.asarray(primary.time, dtype=float)
    b = np.asarray(primary.values[:, 0], dtype=float)
    # the strips are numpy's counts on Origin's edges (-2.5..2.5 and -3.5..3.0 in 0.5 steps)
    r = marginal_series(a, b, kind="histogram", bin_x=fig["bin_x"], bin_y=fig["bin_y"])
    ex, ey = np.arange(-2.5, 2.51, 0.5), np.arange(-3.5, 3.01, 0.5)
    assert r["marginals"]["x"]["edges"] == pytest.approx(ex)
    assert r["marginals"]["y"]["edges"] == pytest.approx(ey)
    assert r["marginals"]["x"]["counts"] == np.histogram(a, bins=ex)[0].tolist()
    assert r["marginals"]["y"]["counts"] == np.histogram(b, bins=ey)[0].tolist()
    assert a.min() >= -2.5 and a.max() <= 2.5 and b.min() >= -3.5 and b.max() <= 3.0


@pytest.mark.realdata
def test_realdata_the_axis_assignment_is_proven_by_the_data() -> None:
    """Swapped (first record = Y) the bins no longer reproduce Origin's range for the column."""
    raw, primary, _ = _load("marginal")
    span = mb.page_span(raw, "Graph1")
    assert span is not None
    first, second = mb.strip_bin_records(raw, span)
    a = np.asarray(primary.time, dtype=float)
    b = np.asarray(primary.values[:, 0], dtype=float)
    assert mb._spec(first, a) is not None and mb._spec(second, b) is not None
    assert mb._spec(first, b) is None and mb._spec(second, a) is None


@pytest.mark.realdata
@pytest.mark.parametrize(
    "name", ["ridgeline", "cdf", "qq", "stacked_histogram", "half_violin", "paired"]
)
def test_realdata_other_specimens_carry_no_bins(name: str) -> None:
    _specimen(name)  # skips when absent
    _, _, figs = _load(name)
    assert not any("bin_x" in f or "bin_y" in f for f in figs)
