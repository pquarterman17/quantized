"""One rule for the Q-Q reference line, the violin's inner bar and dot and the marker sizes of the
strip, Q-Q and paired plots (``frontend/src/lib/statMarkRule.ts``): the export's own numbers, pinned
by ``tests/fixtures/wire/stat_marker_rule.json`` which the canvas side loads too."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_stat_rule as rule  # noqa: E402
from quantized.calc import figure_statplots as fs  # noqa: E402
from quantized.calc.figure_stat_dots import MAX_PT, MIN_PT, POINT_FRACTION, REFERENCE_PLOT_PX  # noqa: E402

RULE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_marker_rule.json").read_text(
        encoding="utf-8"
    )
)


def test_the_constants_are_the_fixtures() -> None:
    assert rule.REFERENCE_AXES_PT == RULE["reference_axes_pt"]
    assert (rule.SCALE_MIN, rule.SCALE_MAX) == (RULE["scale_min"], RULE["scale_max"])
    assert rule.QQ_POINT_AREA == RULE["qq_point_area"]
    assert rule.PAIRED_POINT_AREA == RULE["paired_point_area"]
    assert (rule.VIOLIN_BAR_PT, rule.VIOLIN_DOT_PT, rule.VIOLIN_DOT_EDGE_PT) == (
        RULE["violin_bar_pt"],
        RULE["violin_dot_pt"],
        RULE["violin_dot_edge_pt"],
    )
    s = RULE["strip_dot"]
    assert (REFERENCE_PLOT_PX, MIN_PT, MAX_PT) == (s["reference_plot_px"], s["min"], s["max"])
    assert POINT_FRACTION * REFERENCE_PLOT_PX == pytest.approx(s["diameter_px"])


@pytest.mark.parametrize("case", RULE["strip_cases"])
def test_the_strip_dot_is_the_screens_share_of_the_plot(case: dict[str, Any]) -> None:
    pt = min(MAX_PT, max(MIN_PT, POINT_FRACTION * case["plot_px"]))
    assert pt == pytest.approx(case["diameter"], abs=1e-6)


def _axes(kind: str, monkeypatch: pytest.MonkeyPatch, **kw: Any) -> Any:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes
    monkeypatch.setattr(
        fs, "savefig_bytes", lambda fig, *a, **k: seen.setdefault("fig", fig) and real(fig, *a, **k)
    )
    data = list(np.random.default_rng(1).normal(0, 1, 30))
    fs.render_statplot_figure(
        kind, data if kind == "qq" else [data, data[::-1]], labels=["A", "B"], fmt="png", **kw
    )
    return seen["fig"].axes[0]


def test_the_qq_line_is_solid_and_the_points_have_the_rules_size(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _axes("qq", monkeypatch)
    line = next(ln for ln in ax.lines if ln.get_gid() == "qq-line")
    assert line.get_linestyle() == "-"
    pts = next(c for c in ax.collections if c.get_gid() == "qq-points")
    assert float(pts.get_sizes()[0]) == RULE["qq_point_area"]


def test_the_violins_inner_glyph_has_the_rules_size(monkeypatch: pytest.MonkeyPatch) -> None:
    marks = {"points": "none", "jitter_width": 0.7, "summary": "none", "error_bars": "ci95"}
    ax = _axes("violin", monkeypatch, marks=marks)
    bar = next(ln for ln in ax.lines if ln.get_gid() == "violin-quartiles")
    dot = next(ln for ln in ax.lines if ln.get_gid() == "violin-median")
    assert bar.get_linewidth() == RULE["violin_bar_pt"]
    assert dot.get_markersize() == RULE["violin_dot_pt"]
    assert dot.get_markeredgewidth() == RULE["violin_dot_edge_pt"]
