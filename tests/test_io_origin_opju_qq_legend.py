"""The Q-Q legend (F-932): the export draws the named rows, and an Origin page's default legend maps
to the four column comments (synthetic shapes in CI;
the Origin 2026b specimens skip when absent)."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import matplotlib
import pytest

from quantized.calc.figure_qq import draw_qq
from quantized.io.origin_project.opju_qq_legend import qq_legend

matplotlib.use("Agg")
NAMES = ["Expected Value", "Reference Line", "Lower Percentiles", "Upper Percentiles"]
LAYER = {"legend_labels": ["%(1)", "%(2)", "%(3)", "%(4)"]}
META = {"column_comments": {"B": NAMES[0], "D": NAMES[1], "H": NAMES[2], "I": NAMES[3]}}


def _legend_texts(**opts: Any) -> list[str]:
    import matplotlib.pyplot as plt

    _fig, ax = plt.subplots()
    sample = [float(v) for v in range(1, 21)]
    draw_qq(ax, sample, "norm", {"type": "qq", **opts}, color="C0", line_width=1.0)
    leg = ax.get_legend()
    return [t.get_text() for t in leg.get_texts()] if leg else []


def test_the_export_names_one_row_per_artist_drawn() -> None:
    assert _legend_texts() == []  # no legend unless asked
    assert _legend_texts(legend=NAMES) == NAMES[:2]  # no band: the two band names are not rows
    assert _legend_texts(legend=NAMES, band="order") == NAMES


def test_the_export_legend_stands_right_of_the_frame_inside_the_figure() -> None:
    """F-1013: Origin's Q-Q legend is outside the frame, level with its top."""
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(6, 4))
    sample = [float(v) for v in range(1, 21)]
    opts = {"type": "qq", "legend": NAMES, "band": "order"}
    draw_qq(ax, sample, "norm", opts, color="C0", line_width=1.0)
    fig.tight_layout()
    fig.canvas.draw()
    box = ax.get_legend().get_window_extent()
    frame = ax.get_window_extent()
    assert box.x0 >= frame.x1  # right of the frame, not over the data
    assert box.x1 <= fig.bbox.x1  # nothing cut off at the figure's edge
    assert abs(box.y1 - frame.y1) < 2  # level with the frame's top


def test_the_default_legend_maps_to_the_column_comments() -> None:
    assert qq_legend(LAYER, META, ["B", "D", "H", "I"]) == NAMES


@pytest.mark.parametrize(
    ("layer", "meta", "cols"),
    [
        ({"legend_labels": []}, META, ["B", "D", "H", "I"]),  # edited legend text reads no template
        ({"legend_labels": ["%(1)", "x", "%(3)", "%(4)"]}, META, ["B", "D", "H", "I"]),
        (LAYER, {"column_comments": {"B": "a", "D": "", "H": "c", "I": "d"}}, ["B", "D", "H", "I"]),
        (LAYER, {}, ["B", "D", "H", "I"]),
        (LAYER, META, ["B", "D", "H"]),
    ],
)
def test_anything_unproven_maps_nothing(
    layer: dict[str, Any], meta: dict[str, Any], cols: list[str]
) -> None:
    assert qq_legend(layer, meta, cols) is None


def _specimen(variant: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w35")
    path = root / "qq_pareto_looks" / "qq_looks" / variant / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{variant} specimen not present")
    return path


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "expected"),
    [("control", NAMES), ("sym_red", NAMES), ("legend_text", None), ("tick_font", NAMES)],
)
def test_realdata_specimen_legends(variant: str, expected: list[str] | None) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    _books, figs, _fid = import_specimen(_specimen(variant))
    (fig,) = [f for f in figs if f.get("qq")]
    assert fig["qq"].get("legend") == expected
