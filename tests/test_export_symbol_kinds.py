"""Origin's other symbol shapes (plan item 55, C14): screen == export, the BACKEND half.

``frontend/src/lib/symbolKindsFixture.test.ts`` records the unit outlines and the requests the app
sends in ``symbol_kinds.json``. Here the Python twin holds the same outlines and the exported line
carries them as its marker ``Path`` (not a font glyph), at the size a square of that size has.
"""

from __future__ import annotations

import json
from pathlib import Path as FsPath
from typing import Any

import matplotlib.colors
import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.path import Path

from quantized.app import app
from quantized.calc.figure_symbol_kinds import KIND_FALLBACK, KIND_OUTLINE, valid_kind

client = TestClient(app)
DOC = json.loads(
    (FsPath(__file__).parent / "fixtures" / "wire" / "symbol_kinds.json").read_text("utf-8")
)


def test_the_outlines_are_the_canvas_outlines() -> None:
    assert set(KIND_OUTLINE) == set(DOC["outline"])
    for kind, pts in DOC["outline"].items():
        np.testing.assert_allclose(KIND_OUTLINE[kind], pts, atol=1e-9)
    assert KIND_FALLBACK == DOC["fallback"]
    assert not valid_kind("star") and not valid_kind(3) and valid_kind("hexagon")


def _line(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    body = {
        "dataset": {
            "time": [0, 1, 2],
            "values": [[1], [2], [3]],
            "labels": ["S"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "series_styles": [style],
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (line,) = [ln for ln in kept[-1].axes[0].get_lines() if not str(ln.get_label()).startswith("_")]
    return line


@pytest.mark.parametrize("kind", sorted(DOC["outline"]))
def test_the_exported_marker_is_the_outline_as_a_path(
    monkeypatch: pytest.MonkeyPatch, kind: str
) -> None:
    line = _line(monkeypatch, DOC["requests"][kind])
    marker = line.get_marker()
    assert isinstance(marker, Path), "a Path marker, not a font glyph"
    verts = marker.vertices[: len(DOC["outline"][kind])]
    np.testing.assert_allclose(verts, [(x, -y) for x, y in DOC["outline"][kind]], atol=1e-9)
    assert (kind in DOC["open"]) == (len(marker.codes) == 2)
    assert line.get_markersize() == 8


def test_an_unknown_kind_keeps_the_older_glyph(monkeypatch: pytest.MonkeyPatch) -> None:
    line = _line(
        monkeypatch,
        {"marker": True, "marker_size": 8, "marker_shape": "square", "marker_kind": "bogus"},
    )
    assert line.get_marker() == "s"


def test_a_kind_without_markers_draws_none(monkeypatch: pytest.MonkeyPatch) -> None:
    line = _line(monkeypatch, {"marker_kind": "hexagon"})
    assert line.get_marker() in ("None", None, "", " ")


def test_the_symbol_edge_width_is_the_marker_edge_in_points(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    base = {"marker": True, "marker_size": 8}
    assert (
        _line(monkeypatch, base).get_markeredgewidth() == 1.0
    )  # unset: matplotlib's own, as before
    assert _line(monkeypatch, {**base, "marker_edge_width": 2.5}).get_markeredgewidth() == 2.5
    assert _line(monkeypatch, {**base, "marker_edge_width": 0}).get_markeredgewidth() == 0
    for bad in (-1, 21, "2", True, None):
        assert _line(monkeypatch, {**base, "marker_edge_width": bad}).get_markeredgewidth() == 1.0


def _texts(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any]) -> list[Any]:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    body = {
        "dataset": {
            "time": [0, 1, 2],
            "values": [[1], [2], [3]],
            "labels": ["S"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "series_styles": [style],
    }
    assert client.post("/api/export/figure", json=body).status_code == 200
    monkeypatch.undo()
    return [t for t in kept[-1].axes[0].texts if t.get_gid() == "text-symbol"]


def test_a_text_symbols_colour_bold_and_font_reach_the_export(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    base = {"marker": True, "marker_text": "A", "color": "#112233"}
    plain = _texts(monkeypatch, base)
    assert len(plain) == 3 and plain[0].get_fontweight() == "normal"
    assert (
        matplotlib.colors.to_hex(plain[0].get_color()) == "#112233"
    )  # the series colour, as before
    look = _texts(
        monkeypatch,
        {
            **base,
            "marker_text_color": "#AA3311",
            "marker_text_bold": True,
            "marker_text_font": "serif",
        },
    )
    assert matplotlib.colors.to_hex(look[0].get_color()) == "#aa3311"
    assert look[0].get_fontweight() == "bold" and look[0].get_fontfamily() == ["serif"]
    bad = _texts(
        monkeypatch,
        {
            **base,
            "marker_text_color": "red",
            "marker_text_bold": False,
            "marker_text_font": "Comic",
        },
    )
    assert matplotlib.colors.to_hex(bad[0].get_color()) == "#112233"
    assert bad[0].get_fontweight() == "normal" and bad[0].get_fontfamily() != ["Comic"]


def test_the_older_star_is_the_asterisk_the_canvas_draws(monkeypatch: pytest.MonkeyPatch) -> None:
    line = _line(monkeypatch, {"marker": True, "marker_size": 8, "marker_shape": "star"})
    marker = line.get_marker()
    assert isinstance(marker, Path) and len(marker.codes) == 8  # four open segments, no fill
    np.testing.assert_allclose(marker.vertices[:4], [(-1, 0), (1, 0), (0, -1), (0, 1)], atol=1e-9)
    five = _line(
        monkeypatch,
        {"marker": True, "marker_size": 8, "marker_shape": "star", "marker_kind": "fivestar"},
    )
    assert len(five.get_marker().codes) == 11  # Origin's filled star: ten corners and the close
