"""A free page exported small keeps its axis titles and numbers (``calc.figure_page_plan``): all of
its text gets smaller by one factor instead, and what can not be shown is said in one line."""

from __future__ import annotations

import re
from dataclasses import replace
from itertools import combinations
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_page as fp  # noqa: E402
from quantized.calc.figure_page_left_out import left_out_note  # noqa: E402
from quantized.calc.figure_page_polish import thin_tick_labels  # noqa: E402
from quantized.calc.figure_reduction import LEAST_PT, reduction  # noqa: E402
from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: E402

X = np.linspace(0, 10, 40)


def _panels(
    rows: int, cols: int, *, names: tuple[str, str] = ("Field (Oe)", "Moment (emu)"), **extra: Any
) -> list[fp.PagePanel]:
    """A grid of panels whose gaps suit a page of 7 in or more."""
    out = []
    for i in range(rows * cols):
        r, c = divmod(i, cols)
        rect = ((c + 0.18) / cols, (r + 0.05) / rows, 0.80 / cols, 0.76 / rows)
        out.append(
            fp.PagePanel(
                x=X, series=[("A", np.sin(X + i) * 100)], row=r, col=c, x_label=names[0],
                y_label=names[1], page_rect=rect, **extra,
            )
        )
    return out


def _render(
    monkeypatch: pytest.MonkeyPatch, panels: list[fp.PagePanel], size: tuple[float, float],
    fmt: str = "png", **k: Any,
) -> tuple[Any, bytes, list[str]]:
    held: dict[str, Any] = {}
    real = fp.savefig_bytes

    def grab(fig: Any, *a: Any, **kw: Any) -> bytes:
        held["fig"] = fig
        return real(fig, *a, **kw)

    monkeypatch.setattr(fp, "savefig_bytes", grab)
    rows, cols = max(p.row for p in panels) + 1, max(p.col for p in panels) + 1
    # an imported page at its own size: the frames a user placed never give any room, and what
    # such a page does instead is in test_figure_page_placed.py
    k.setdefault("origin_page", {"ref_width_in": size[0]})
    with collect_figure_warnings() as said:
        data = fp.render_figure_page(
            panels, rows=rows, cols=cols, fmt=fmt, dpi=100, width_in=size[0], height_in=size[1],
            **k)
    monkeypatch.setattr(fp, "savefig_bytes", real)
    fig = held["fig"]
    fig.draw_without_rendering()
    return fig, data, list(said)


def _numbers(axis: Any) -> list[Any]:
    lo, hi = sorted(axis.get_view_interval())
    return [
        t.label1 for t in axis.get_major_ticks()
        if lo <= t.get_loc() <= hi and t.label1.get_visible() and t.label1.get_text().strip()
    ]


def _boxes(fig: Any) -> list[Any]:
    rend = fig.canvas.get_renderer()
    texts = [t for ax in fig.axes for a in (ax.xaxis, ax.yaxis) for t in _numbers(a)]
    texts += [a.label for ax in fig.axes for a in (ax.xaxis, ax.yaxis) if a.label.get_text()]
    return [t.get_window_extent(rend) for t in texts]


@pytest.mark.parametrize(("rows", "cols"), [(2, 2), (1, 3), (3, 1), (3, 2)])
def test_a_small_page_keeps_every_title_and_two_numbers_an_axis(
    monkeypatch: pytest.MonkeyPatch, rows: int, cols: int
) -> None:
    size = (3.5, min(0.8, 2.8 / cols) * rows)
    fig, _, _ = _render(monkeypatch, _panels(rows, cols), size)
    k = reduction(fig)
    assert k < 1.0
    for ax in fig.axes:
        for axis, name in ((ax.xaxis, "Field (Oe)"), (ax.yaxis, "Moment (emu)")):
            assert axis.label.get_visible()
            assert " ".join(axis.label.get_text().split()) == name
            assert len(_numbers(axis)) >= 2
            assert axis.label.get_fontsize() * k >= LEAST_PT - 0.05
            assert all(t.get_fontsize() * k >= LEAST_PT - 0.05 for t in _numbers(axis))
    for a, b in combinations(_boxes(fig), 2):
        wide = min(a.x1, b.x1) - max(a.x0, b.x0)
        assert not (wide > 1 and min(a.y1, b.y1) - max(a.y0, b.y0) > 1)


def test_the_text_of_a_reduced_page_keeps_one_ratio(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _, said = _render(monkeypatch, _tight(), (3.5, 2.1))
    assert reduction(fig) < 1.0
    titles = {round(float(a.label.get_fontsize()), 3) for ax in fig.axes
              for a in (ax.xaxis, ax.yaxis)}
    assert len(titles) == 1
    size = fig.axes[0].xaxis.get_major_ticks()[0].label1.get_fontsize() * reduction(fig)
    full = _render(monkeypatch, _panels(1, 3), (15.0, 5.0))[0]
    was = full.axes[0].xaxis.get_major_ticks()[0].label1.get_fontsize()
    percent = f"({100 * size / was:.0f} %)"  # what a reader measures, not a factor of ours
    assert [s for s in said if "made smaller" in s] == [
        f"The text of this page was made smaller {percent} so that it fits."]


def test_a_page_with_room_is_not_reduced(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _, said = _render(monkeypatch, _panels(2, 2), (10.0, 8.0))
    assert reduction(fig) == 1.0 and said == []


def _tight() -> list[fp.PagePanel]:
    """Three panels whose gaps are too small for their text at 3.5 in whatever is tried."""
    panels = _panels(1, 3, names=("Field (Oe)", "Magnetization"))
    return [
        replace(p, page_rect=(0.14 + i * 0.29, 0.1, 0.25, 0.6)) for i, p in enumerate(panels)
    ]


def test_what_is_left_out_is_said_with_a_width_that_is_true(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, _, said = _render(monkeypatch, _tight(), (2.0, 1.2))
    (line,) = [s for s in said if "left out" in s]
    found = re.search(r"left out at 2 in\. (?:It fits|They fit) at ([\d.]+) in\.$", line)
    assert found, line
    width = float(found[1])
    fig, _, said = _render(monkeypatch, _tight(), (width, 1.2 * width / 2.0))
    assert not [s for s in said if "left out" in s]
    assert all(len(_numbers(a)) >= 2 for ax in fig.axes for a in (ax.xaxis, ax.yaxis))


def test_no_width_is_promised_where_none_is_known(monkeypatch: pytest.MonkeyPatch) -> None:
    from matplotlib.figure import Figure

    fig = Figure()
    ax = fig.add_subplot()
    ax.set_ylabel("R")
    ax.yaxis.label.set_visible(False)
    asked: list[int] = []
    fits: list[float | None] = [None, 7.0]

    def at() -> float | None:
        asked.append(1)
        return fits[len(asked) - 1]

    assert left_out_note(fig, [ax], ["a"], 3.5, at) == [
        "1 axis title (y of panel a) left out at 3.5 in. A larger page has more room."]
    assert left_out_note(fig, [ax], ["a"], 3.5, at) == [
        "1 axis title (y of panel a) left out at 3.5 in. It fits at 7 in."]
    fig.qz_page_axes = ([ax], [True])  # an inset has only the room its own panel leaves
    assert "larger page" in left_out_note(fig, [ax], ["a"], 3.5, at)[0] and len(asked) == 2


def test_a_reduced_page_keeps_the_two_end_numbers_of_an_axis() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    def shown(k: float) -> list[str]:
        fig = Figure(figsize=(3, 2), dpi=100)
        FigureCanvasAgg(fig)
        fig.qz_reduced = k
        ax = fig.add_axes((0.3, 0.3, 0.32, 0.5))
        ax.set_xlim(0, 20)
        ax.set_xticks([0, 10, 20], ["1000.00", "1000.10", "1000.20"])
        fig.draw_without_rendering()
        thin_tick_labels(ax)
        fig.draw_without_rendering()
        return [t.get_text() for t in _numbers(ax.xaxis)]

    assert shown(0.6) == ["1000.00", "1000.20"]


def test_a_right_title_in_the_last_column_stays_on_the_page(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    panels = [
        replace(
            p, series=[*p.series, ("B", np.cos(X) * 50 + 100)], y2_mask=[False, True],
            y2_label="Magnetic field (mT)", page_rect=(0.13, 0.05 + i * 0.32, 0.79, 0.19),
        )
        for i, p in enumerate(_panels(3, 1))
    ]
    fig, _, said = _render(monkeypatch, panels, (3.5, 3.5), origin_page=None)
    assert reduction(fig) < 1.0  # these frames give nothing: the text alone makes the room
    rend = fig.canvas.get_renderer()
    right = [a.yaxis.label for a in fig.axes if a.get_ylabel() == "Magnetic field (mT)"]
    assert len(right) == 3
    assert all(t.get_window_extent(rend).x1 <= fig.bbox.width for t in right)
    assert not [s for s in said if "edge" in s]


def test_a_legend_built_again_does_not_cover_the_line_above_its_names() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_legend_row import reflow

    def height(k: float) -> tuple[float, float]:
        fig = Figure(figsize=(4, 3), dpi=100)
        FigureCanvasAgg(fig)
        fig.qz_reduced = k
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1], label="Resistance (Ohm)")
        legend = ax.legend(fontsize=10)
        fig.draw_without_rendering()
        was = legend.get_window_extent().height
        reflow(legend, 10.0, 1)
        fig.draw_without_rendering()
        return float(was), float(legend.get_window_extent().height)

    was, now = height(0.6)
    assert now == pytest.approx(was, abs=0.5)


def test_a_category_name_cut_short_counts_as_a_fault() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_page_judge import axis_names, judge_page

    def score(names: list[str]) -> float:
        fig = Figure(figsize=(6, 3), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_axes((0.2, 0.3, 0.7, 0.6))
        ax.set_xlim(-0.5, 1.5)
        ax.set_xticks([0, 1], names)
        fig.qz_page_axes = ([ax], [False])
        fig.draw_without_rendering()
        return judge_page(fig, axis_names(fig)).score()

    assert score(["Temp\u2026", "Temp\u2026"]) > score(["Temperate wet", "Temperate dry"])


def test_a_smaller_page_that_cannot_win_is_not_drawn(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every name stands and one pair of texts touches (score 4). Text at 80 % costs 6 by itself,
    so that page is worse even without a fault: drawing it only took time."""
    from quantized.calc import figure_page_plan as plan
    from quantized.calc.figure_page_judge import Faults

    drawn: list[float] = []
    real = plan.draw_page

    def draw(*args: Any, **kwargs: Any) -> Any:
        drawn.append(kwargs.get("reduce", 1.0))
        return real(*args, **kwargs)

    monkeypatch.setattr(plan, "draw_page", draw)
    monkeypatch.setattr(plan, "judge_page", lambda *a: Faults(clash=1, cure=0.8))
    monkeypatch.setattr(plan, "_worth", lambda faults: True)
    _render(monkeypatch, _panels(2, 2), (10.0, 8.0))
    assert drawn == [1.0]
