"""A page is made smaller only for what a reader would see on it at full size
(``calc.figure_page_plan``), its titles stay whole and on the page, and an error in the plan does
not cost the export."""

from __future__ import annotations

import logging
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402

from quantized.calc import figure_page as fp  # noqa: E402
from quantized.calc import figure_page_plan as plan  # noqa: E402
from quantized.calc.figure_page_compose import draw_page  # noqa: E402
from quantized.calc.figure_page_edge_titles import titles_on_page  # noqa: E402
from quantized.calc.figure_page_fit import fit_titles  # noqa: E402
from quantized.calc.figure_page_left_out import left_out_note  # noqa: E402
from quantized.calc.figure_reduction import reduction  # noqa: E402
from quantized.calc.figure_text_ink import Ink  # noqa: E402
from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: E402

X = np.linspace(0, 10, 40)


def _panels(
    rows: int, cols: int, w: float = 0.66, h: float = 0.66, left: float = 0.18, **extra: Any
) -> list[fp.PagePanel]:
    """Panels with a zero at the foot of both axes: the boxes of the two numbers overlap."""
    out = []
    for i in range(rows * cols):
        r, c = divmod(i, cols)
        out.append(
            fp.PagePanel(
                x=X, series=[("A", X * 7)], row=r, col=c, x_label="Field (Oe)",
                y_label="Moment (emu)",
                page_rect=((c + left) / cols, (r + 0.05) / rows, w / cols, h / rows),
                **{"overrides": {"x_lim": (0, 10), "y_lim": (0, 80)}, **extra},
            )
        )
    return out


def _bare_export(monkeypatch: pytest.MonkeyPatch, *a: Any) -> bytes:
    """The page without its plan."""
    with monkeypatch.context() as m:
        m.setattr(fp, "plan_page", draw_page)
        return _export(*a)[0]


def _export(panels: list[fp.PagePanel], size: tuple[float, float]) -> tuple[bytes, list[str]]:
    rows, cols = max(p.row for p in panels) + 1, max(p.col for p in panels) + 1
    with collect_figure_warnings() as said:
        data = fp.render_figure_page(
            panels, rows=rows, cols=cols, fmt="png", dpi=100, width_in=size[0], height_in=size[1])
    return data, list(said)


@pytest.mark.parametrize(
    ("rows", "cols", "size"), [(2, 2, (5.6, 4.8)), (3, 2, (5.6, 7.2)), (1, 3, (8.4, 2.4))]
)
def test_a_page_on_which_nothing_touches_is_written_as_if_there_was_no_plan(
    monkeypatch: pytest.MonkeyPatch, rows: int, cols: int, size: tuple[float, float]
) -> None:
    data, said = _export(_panels(rows, cols), size)
    assert data == _bare_export(monkeypatch, _panels(rows, cols), size)
    assert said == []


def test_a_page_with_a_fault_that_shows_is_still_made_smaller() -> None:
    _, said = _export(_panels(2, 2, w=0.78), (3.0, 2.6))
    assert any("made smaller" in s for s in said)


@pytest.mark.parametrize("part", ["judge_page", "page_bands", "text_sizes"])
def test_an_error_in_the_plan_gives_the_page_without_it(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, part: str
) -> None:
    def broken(*_a: Any, **_k: Any) -> Any:
        raise ZeroDivisionError("a page nobody thought of")

    panels, size = _panels(2, 2, w=0.78), (3.0, 2.6)
    plain = _bare_export(monkeypatch, panels, size)
    monkeypatch.setattr(plan, part, broken)
    with caplog.at_level(logging.ERROR, logger=plan.__name__):
        data, said = _export(panels, size)
    assert data == plain
    assert [r for r in caplog.records if r.exc_info]
    assert not any("nobody thought of" in s for s in said)


def _page(*frames: tuple[float, float, float, float]) -> Any:
    fig = Figure(figsize=(5, 3), dpi=100)
    FigureCanvasAgg(fig)
    axes = [fig.add_axes(f) for f in frames]
    fig.qz_page_axes = (axes, [False] * len(axes))
    return fig


def test_letters_count_and_not_the_boxes_round_them() -> None:
    fig = _page()
    low = fig.text(0.5, 0.5, "aaa", fontsize=20, va="baseline")
    fig.canvas.draw()
    b = low.get_window_extent()
    # its box starts under the top of the first one's, which holds no letter there
    high = fig.text(0.5, (b.y1 - 6) / fig.bbox.height, "aaa", fontsize=20, va="bottom")
    on = fig.text(0.5, 0.505, "aaa", fontsize=20, va="baseline")
    fig.canvas.draw()

    def box(t: Any) -> Any:
        return tuple(float(v) for v in t.get_window_extent().extents)

    ink = Ink(fig)
    assert low.get_window_extent().overlaps(high.get_window_extent())
    assert not ink.touch(low, box(low), high, box(high))
    assert ink.touch(low, box(low), on, box(on))
    assert ink.on(low, box(low), (0, 0, 500, 300)) and not ink.on(low, box(low), (0, 0, 99, 99))
    out = fig.text(-0.02, 0.2, "MMM", fontsize=20)
    assert ink.off_page(out, box(out)) and not ink.off_page(low, box(low))


def test_a_title_moves_off_the_middle_before_it_is_cut() -> None:
    # the frames beside it leave room to the right of the middle, not to the left
    fig = _page((0.35, 0.45, 0.2, 0.4), (0.05, 0.05, 0.2, 0.4))
    title = fig.axes[0].xaxis.label
    title.set_text("Temperature_of_the_sample")
    title.set_fontsize(20)
    fig.canvas.draw()
    fit_titles(fig, fig.axes)
    assert title.get_text() == "Temperature_of_the_sample"
    assert title.get_position()[0] > 0.5
    box = title.get_window_extent()
    assert not box.overlaps(fig.axes[1].get_window_extent())


def test_a_title_cut_short_is_named() -> None:
    fig = _page((0.35, 0.45, 0.2, 0.4), (0.05, 0.05, 0.2, 0.5), (0.65, 0.05, 0.3, 0.5))
    title = fig.axes[0].xaxis.label
    title.set_text("Temperature_of_the_sample_holder_and_more")
    title.set_fontsize(20)
    fig.canvas.draw()
    fit_titles(fig, fig.axes)
    assert title.get_text().endswith("…")
    assert left_out_note(fig, fig.axes, ["(a)", "(b)", "(c)"], 3.5, lambda: 7.0) == [
        "1 axis title (x of panel (a)) cut short at 3.5 in. It fits at 7 in."
    ]


def test_a_title_that_the_edge_cut_is_kept_whole(monkeypatch: pytest.MonkeyPatch) -> None:
    """A low frame at the top of the page: its Y title is longer than the frame, and the page's
    top edge went through it."""
    panels = [
        fp.PagePanel(
            x=X, series=[("A", X * 7)], row=i, col=0, y_label="Moment (emu)",
            page_rect=(0.18, (i + 0.02) / 3, 0.75, 0.28 / 3),
            overrides={"x_lim": (0, 10), "y_lim": (0, 80)},
        )
        for i in range(3)
    ]
    held: list[Any] = []
    real = fp.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        held.append(fig)
        return real(fig, *a, **k)

    monkeypatch.setattr(fp, "savefig_bytes", grab)
    _, said = _export(panels, (3.5, 5.0))
    assert reduction(held[0]) == 1.0 and not any("left out" in s for s in said)
    label = held[0].axes[0].yaxis.label
    assert " ".join(label.get_text().split()) == "Moment (emu)"
    assert label.get_window_extent().y1 <= held[0].bbox.y1 + 1.0


def test_a_title_a_little_over_the_edge_moves_just_that_far() -> None:
    fig = _page((0.7, 0.3, 0.25, 0.4))
    title = fig.axes[0].xaxis.label
    title.set_text("Temperature of the sample")
    title.set_fontsize(11)
    fig.canvas.draw()
    over = title.get_window_extent().x1 - fig.bbox.x1
    assert 0 < over < 0.3 * 0.25 * fig.bbox.width
    titles_on_page(fig)
    assert title.get_text() in ("Temperature of the sample", "Temperature of\nthe sample")
    assert title.get_window_extent().x1 <= fig.bbox.x1
    assert fig.qz_title_cure == 1.0
