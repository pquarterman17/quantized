"""The label of a horizontal reference line with no place of its own, in the export: at the start
of its line, above it, unless a curve, the frame or an earlier such label is in the way there; then
the other end of the plot, then below the line (``calc.figure_refline_flat``). The order is the
shared fixture ``refline_flat_labels.json``, which the canvas reads too (``refLabelFlat.test.ts``).
Measured on the drawn figure: the curve's own drawn path against the label's box."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest
from matplotlib.path import Path as MPath
from matplotlib.text import Annotation, Text

from quantized.calc.figure import render_figure
from quantized.calc.figure_probe import probe_of
from quantized.calc.figure_refline_box import PAD_EM
from quantized.calc.figure_refline_flat import flat_place

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "refline_flat_labels.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FIX["cases"], ids=[c["name"] for c in FIX["cases"]])
def test_shared_order(case: dict[str, Any]) -> None:
    blocked = {tuple(b) for b in case["blocked"]}
    assert list(flat_place(lambda p, s: (p, s) in blocked)) == case["out"]


def _draw(ys: list[float], lines: list[dict[str, Any]], *, y2: bool = False, **more: Any) -> Any:
    """The drawn figure; ``y2`` adds a second Y axis, 0 to 100, with a curve along its foot."""
    x = [float(v) for v in range(0, 101, 5)]
    ov = {"ref_lines": lines, "x_lim": [0, 100], "y_lim": [0, 8], **more}
    series, kw = [("I", ys)], {}
    if y2:
        series, kw = [*series, ("T", [5.0] * len(x))], {"y2_mask": [False, True]}
        ov["y2_lim"] = [0, 100]
    with to.capture() as caps:
        assert render_figure(x, series, fmt="png", dpi=100, overrides=ov, **kw)
    fig = caps[-1][0]
    fig.canvas.draw()
    return fig


def _labels(fig: Any) -> list[Any]:
    rend = fig.canvas.get_renderer()
    out = []
    for note in (t for ax in fig.axes for t in ax.texts if isinstance(t, Annotation)):
        pad = PAD_EM * note.get_fontsize() * rend.points_to_pixels(1.0)
        out.append(Text.get_window_extent(note, rend).padded(pad))
    return out


def _on_curve(fig: Any, box: Any) -> bool:
    line = next(ln for ln in fig.axes[0].lines if not str(ln.get_gid() or "").startswith("refline"))
    path = MPath(line.get_transform().transform(line.get_xydata()))
    return bool(path.intersects_bbox(box, filled=False))


def _line_y(fig: Any, value: float) -> float:
    return float(fig.axes[0].transData.transform((0, value))[1])


START = [4.3 if v <= 30 else 1.0 for v in range(0, 101, 5)]  # just above the line at the start only


def test_free_start_keeps_its_place() -> None:
    fig = _draw([1.0] * 21, [{"axis": "y", "value": 4.0, "label": "Ms saturation"}])
    (box,) = _labels(fig)
    frame = fig.axes[0].get_window_extent()
    assert box.x0 - frame.x0 < 20 and box.y0 >= _line_y(fig, 4.0)


def test_curve_at_the_start_moves_the_label_to_the_other_end() -> None:
    fig = _draw(START, [{"axis": "y", "value": 4.0, "label": "Ms saturation"}])
    (box,) = _labels(fig)
    frame = fig.axes[0].get_window_extent()
    assert not _on_curve(fig, box)
    assert frame.x1 - box.x1 < 20  # at the end of the plot
    assert box.y0 >= _line_y(fig, 4.0)  # still above its line
    assert frame.x0 <= box.x0 and box.x1 <= frame.x1 and box.y1 <= frame.y1


def test_curve_above_the_whole_line_puts_the_label_below() -> None:
    fig = _draw([4.3] * 21, [{"axis": "y", "value": 4.0, "label": "Ms saturation"}])
    (box,) = _labels(fig)
    assert not _on_curve(fig, box)
    assert box.y1 <= _line_y(fig, 4.0)


def test_two_labels_do_not_overlap() -> None:
    lines = [
        {"axis": "y", "value": 4.0, "label": "Ms saturation"},
        {"axis": "y", "value": 4.1, "label": "Mr remanence"},
    ]
    fig = _draw([1.0] * 21, lines)
    a, b = _labels(fig)
    assert not a.overlaps(b)


def test_automatic_labels_keep_off_a_label_the_user_placed() -> None:
    """The canvas half: refLabelFlatDraw.test.ts, same name. "(220)" was printed under "(311)"."""
    for lines in (
        [{"axis": "x", "value": 64.0, "label": "(220)"},
         {"axis": "x", "value": 86.0, "label": "(311)", "label_pos": "s", "label_side": "b"}],
        [{"axis": "x", "value": 86.0, "label": "(311)", "label_pos": "s", "label_side": "b"},
         {"axis": "x", "value": 64.0, "label": "(220)"}],
        [{"axis": "y", "value": 4.0, "label": "Ms saturation"},
         {"axis": "y", "value": 4.1, "label": "Mr", "label_pos": "s", "label_side": "a"}],
        [{"axis": "y", "value": 7.3, "label": "Ms saturation"},
         {"axis": "x", "value": 3.0, "label": "(111)"}],
    ):
        a, b = _labels(_draw([1.0] * 21, lines))
        assert not a.overlaps(b), lines


Y2_PLACED = {
    "axis": "y2", "value": 99.0, "label": "Saturation", "label_pos": "s", "label_side": "b",
}
Y2_AUTO = {"axis": "y2", "value": 50.0, "label": "Remanence"}


@pytest.mark.parametrize("lines", [
    [{"axis": "x", "value": 2.0, "label": "Transition"}, Y2_PLACED],
    [Y2_PLACED, {"axis": "x", "value": 2.0, "label": "Transition"}],
    [{"axis": "y", "value": 7.55, "label": "Ms"}, Y2_PLACED],
    [{"axis": "y", "value": 4.1, "label": "Ms", "label_pos": "s", "label_side": "a"}, Y2_AUTO],
    [Y2_AUTO, {"axis": "y", "value": 4.1, "label": "Ms", "label_pos": "s", "label_side": "a"}],
    [{"axis": "y", "value": 4.1, "label": "Ms"}, Y2_AUTO],
    [Y2_AUTO, {"axis": "y", "value": 4.1, "label": "Ms"}],
    [{"axis": "x", "value": 2.0, "label": "Transition"}, {**Y2_AUTO, "value": 95.0}],
], ids=["x-y2placed", "y2placed-x", "y-y2placed", "yplaced-y2",
        "y2-yplaced", "y-y2", "y2-y", "x-y2"])
@pytest.mark.parametrize("turned", [False, True], ids=["upright", "turned"])
def test_labels_of_the_two_y_axes_keep_off_each_other(
    lines: list[dict[str, Any]], turned: bool
) -> None:
    """One rule for the whole plot, as on the canvas (refLabelFlatDraw.test.ts): the label of a y2
    line is drawn on a twin axes, and an automatic label was printed over a placed one there."""
    a, b = _labels(_draw([1.0] * 21, lines, y2=True, exchange_xy=turned))
    assert not a.overlaps(b), (a.bounds, b.bounds)


def test_the_first_listed_line_keeps_the_better_place_on_either_y_axis() -> None:
    """The canvas places automatic labels in the order of the lines, whichever axis they read."""
    y = {"axis": "y", "value": 4.1, "label": "Ms"}
    for lines, first in (([y, Y2_AUTO], 0), ([Y2_AUTO, y], 1)):
        fig = _draw([1.0] * 21, lines, y2=True)
        boxes = _labels(fig)  # the y label, then the y2 one
        mid = fig.axes[0].get_window_extent().x0 + 100
        assert boxes[first].x0 < mid < boxes[1 - first].x0, (lines, [b.bounds for b in boxes])


def test_the_measuring_copy_places_the_labels_of_both_y_axes() -> None:
    from quantized.calc.figure_render import render_scope

    lines = [{"axis": "y", "value": 4.1, "label": "Ms", "label_pos": "s", "label_side": "a"},
             Y2_AUTO, {"axis": "y", "value": 4.2, "label": "Mr"}]
    fig = _draw([1.0] * 21, lines, y2=True)
    with render_scope():
        probe = probe_of(fig)
        probe.canvas.draw()
        fig.canvas.draw()
        for real, copy in zip(_labels(fig), _labels(probe), strict=True):
            assert np.allclose(real.extents, copy.extents, atol=0.5)
    ours = {id(t) for ax in fig.axes for t in ax.texts}
    held = [s.note for ax in probe.axes for t in ax.texts
            if (s := t.__dict__.get("update_positions")) is not None and hasattr(s, "note")]
    assert held and not ours & {id(n) for n in held}


def test_the_measuring_copy_places_its_own_labels() -> None:
    """The export looks for text collisions on a copy of the figure (``figure_probe``): its label
    stands where the real figure's does, so the legend fit measures the box that is drawn.

    Both are measured under ``render_scope`` (unhinted text, as every export draws). Outside it,
    matplotlib's default hinting rounds each glyph advance to whole pixels, so a copy measured
    fresh is ~2.7 px wider than the figure whose layout was cached under the scope; that is a
    different font setting, not a placement fault, and it differs by platform's font files."""
    from quantized.calc.figure_render import BASE_RC, render_scope

    fig = _draw(START, [{"axis": "y", "value": 4.0, "label": "Ms saturation"}])
    with render_scope():
        assert matplotlib.rcParams["text.hinting"] == BASE_RC["text.hinting"]
        probe = probe_of(fig)
        probe.canvas.draw()
        fig.canvas.draw()
        (real,) = _labels(fig)
        (copy,) = _labels(probe)
        (a,) = (t for t in fig.axes[0].texts if isinstance(t, Annotation))
        (b,) = (t for t in probe.axes[0].texts if isinstance(t, Annotation))
        assert a.get_fontproperties() == b.get_fontproperties()
        assert a.get_fontsize() == b.get_fontsize() and fig.dpi == probe.dpi
    assert abs(real.x0 - copy.x0) < 0.5 and abs(real.x1 - copy.x1) < 0.5
    assert abs(real.y0 - copy.y0) < 0.5 and abs(real.y1 - copy.y1) < 0.5


def test_the_search_runs_once_per_layout(monkeypatch: pytest.MonkeyPatch) -> None:
    """The legend's scoring reads every label's box several times per draw; the search (every
    curve point, four candidates) runs again only when the layout changes."""
    import quantized.calc.figure_refline_flat as flat

    fig = _draw(START, [{"axis": "y", "value": 4.0, "label": "Ms saturation"}])
    calls: list[int] = []
    real = flat.curves_of
    monkeypatch.setattr(flat, "curves_of", lambda ax, k: calls.append(1) or real(ax, k))
    rend = fig.canvas.get_renderer()
    note = next(t for t in fig.axes[0].texts if isinstance(t, Annotation))
    for _ in range(5):
        note.get_window_extent(rend)
    assert calls == []  # the drawn layout is already settled
    fig.axes[0].set_ylim(0, 9)
    note.get_window_extent(rend)
    note.get_window_extent(rend)
    assert len(calls) == 1
