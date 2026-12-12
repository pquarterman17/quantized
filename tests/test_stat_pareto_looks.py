"""The Stat Pareto's cumulative-line dash and the page text sizes on its right axis (F-930, F-931):
export, the Origin reader on synthetic records, and the one-property specimens (skipped when
absent)."""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_dist3 import draw_dist3_panel
from quantized.io.origin_project import opju_pareto_dash as mod
from quantized.io.origin_project.opju_pareto_dash import apply_pareto_dash, pareto_line_dash

matplotlib.use("Agg")
client = TestClient(app)
SIDE = {"lim": None, "reversed": False, "scale": "linear", "step": None, "minor": 0, "fmt": None,
        "title": "", "titleStyle": "", "grid": None}


def _line(**opts: Any) -> Any:
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots()
    full = {"type": "pareto", "count": True, **opts}
    draw_dist3_panel(ax, "pareto", [], ["a", "a", "b"], full, None, 1.0)
    return next(ln for a in fig.axes for ln in a.lines if ln.get_gid() == "pareto-line")


def test_the_line_is_solid_unless_a_dash_is_asked() -> None:
    assert _line().get_linestyle() == "-"
    assert _line(line_dash="dotted").get_linestyle() == ":"
    assert _line(line_dash="dashed").get_linestyle() == "--"
    assert _line(line_dash="shortdashdot").get_linestyle() != "-"  # Origin's own lengths


def test_the_route_refuses_an_unknown_dash() -> None:
    dist3 = {"type": "pareto", "count": True, "line_dash": "wavy"}
    body = {"kind": "pareto", "data": [], "labels": ["a", "b"], "fmt": "svg", "x_label": "A",
            "y_label": "Count", "filename": "p", "dist3": dist3}
    assert client.post("/api/export/statplot-figure", json=body).status_code == 422
    body["dist3"]["line_dash"] = "dotted"
    assert client.post("/api/export/statplot-figure", json=body).status_code == 200


def test_the_right_axis_takes_the_pages_tick_and_title_sizes() -> None:
    dist3 = {"type": "pareto", "count": False, "value_label": "Count"}
    body = {"kind": "pareto", "data": [33, 24, 12], "labels": ["a", "b", "c"], "fmt": "svg",
            "x_label": "A", "y_label": "Count", "filename": "p", "dist3": dist3,
            "stat_axes": {"x": SIDE, "y": SIDE, "frame": None, "tickPx": 22, "titlePx": 30}}
    svg = client.post("/api/export/statplot-figure", json=body).text
    sizes = set(re.findall(r"font-size: ([\d.]+)px", svg))
    assert sizes == {"16.5", "22.5"}  # no text left at the 10 px default, the right axis included


# ---- the reader, on synthetic records -------------------------------------------------------

def _record(plot: int, dash: int) -> bytes:
    r = bytearray(519)
    r[76], r[18] = plot, dash
    return bytes(r)


@pytest.fixture
def stream(monkeypatch: pytest.MonkeyPatch) -> Any:
    def make(records: list[bytes], *, anchors: int = 2) -> bytes:
        monkeypatch.setattr(mod, "page_span", lambda _b, _n: (0, 900))
        monkeypatch.setattr(mod, "_anchors", lambda _b: [10, 100, 1000][:anchors])
        monkeypatch.setattr(mod, "_records", lambda _b, _lo, _hi: records)
        return b"\x00" * 1200
    return make


def test_a_proven_non_solid_dash_maps_and_solid_does_not(stream: Any) -> None:
    assert pareto_line_dash(stream([_record(0xC8, 0), _record(0xCA, 2)]), "G") == "dotted"
    assert pareto_line_dash(stream([_record(0xCA, 0)]), "G") is None  # a new page's solid line
    assert pareto_line_dash(stream([_record(0xCA, 5)]), "G") == "shortdash"


def test_anything_unproven_maps_nothing(stream: Any) -> None:
    assert pareto_line_dash(stream([_record(0xCA, 2), _record(0xCA, 2)]), "G") is None  # two plots
    assert pareto_line_dash(stream([_record(0xC8, 2)]), "G") is None  # not the line + symbol plot
    assert pareto_line_dash(stream([_record(0xCA, 101)]), "G") is None  # a custom list
    assert pareto_line_dash(stream([_record(0xCA, 2)], anchors=1), "G") is None  # not two layers


def test_only_plain_pareto_figures_get_the_dash(stream: Any) -> None:
    b = stream([_record(0xCA, 2)])
    figs = [
        {"name": "G", "curves": [{"plotType": "pareto"}]},
        {"name": "G", "curves": [{"plotType": "pareto"}], "pareto_centre_line": True},
        {"name": "G", "curves": [{"plotType": "column"}]},
    ]
    out = apply_pareto_dash(figs, b)
    assert out[0]["pareto_line_dash"] == "dotted"
    assert "pareto_line_dash" not in out[1] and "pareto_line_dash" not in out[2]


# ---- the specimens (Origin 2026b, one property each) -----------------------------------------

def _specimen(variant: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w35")
    path = root / "qq_pareto_looks" / "pareto_looks" / variant / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{variant} specimen not present")
    return path


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "expected"),
    [("control", None), ("line_dash", "dotted"), ("line_wide", None), ("tick_font", None),
     ("axis_title_font", None), ("page_title_font", None)],
)
def test_realdata_one_property_specimens(variant: str, expected: str | None) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    _books, figs, _fid = import_specimen(_specimen(variant))
    (fig,) = [f for f in figs if any(c.get("plotType") == "pareto" for c in f["curves"])]
    assert fig.get("pareto_line_dash") == expected
