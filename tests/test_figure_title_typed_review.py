"""Typed title breaks, second review: a clean title is left alone, a slightly wide one shrinks
before it is broken, the styled overlay draws what the title holds, and a figure page keeps the
panel letter."""

from __future__ import annotations

from typing import Any

import matplotlib.figure as mpl_figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import create_app
from quantized.calc.figure_layout import apply_figure_layout
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_rich_runs import attach_runs
from quantized.calc.figure_title_fit import fit_titles
from quantized.calc.rich_spans import parse_spans


def _width(title: str, size: float) -> float:
    with render_scope():
        fig = Figure(figsize=(7, 5), dpi=100)
        FigureCanvasAgg(fig)
        label = fig.add_subplot().set_title(title, fontsize=size)
        return float(label.get_window_extent().width / fig.bbox.width)


def _fit(title: str, size: float) -> tuple[str, float]:
    with render_scope():
        fig = Figure(figsize=(7, 5), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_title(title, fontsize=size)
        apply_figure_layout(fig, {})
        fit_titles(fig)
        return ax.title.get_text(), float(ax.title.get_fontsize())


TWO = "Time series of the fractions of infected cells\nat low MOI"


def _size_for(title: str, share: float) -> float:
    return 20 * share / _width(title, 20)


def test_a_clean_title_wider_than_the_frame_is_left_as_typed() -> None:
    size = _size_for(TWO, 0.90)
    assert _fit(TWO, size) == (TWO, size)


def test_a_slightly_wide_title_shrinks_before_it_is_broken_anew() -> None:
    size = _size_for(TWO, 1.08)
    text, got = _fit(TWO, size)
    assert text == TWO and 0.8 * size <= got < size


@pytest.mark.parametrize(
    "typed",
    [
        "red head\n\nsecond line of the title",
        "red head\n\n\nsecond line",
        "\nred head\nsecond line",
        "red head\nsecond line\n\n",
    ],
)
def test_the_overlay_keeps_every_word_on_its_line_around_blank_lines(typed: str) -> None:
    runs = parse_spans(f"<color=#ff0000>{typed[:5]}</color>{typed[5:]}")
    assert runs
    fig = Figure()
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    ax.set_title(typed)
    overlay = attach_runs(ax.title, runs)
    rows = ["".join(run.text for run in row) for row in overlay._rows()]
    assert rows == typed.split("\n")


def test_the_overlay_draws_the_cut_line_not_the_whole_one() -> None:
    runs = parse_spans("<color=#ff0000>" + "W" * 90 + "</color>\nlast line")
    assert runs
    fig = Figure()
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    ax.set_title("x")
    overlay = attach_runs(ax.title, runs)
    ax.title.set_text("WWWW…\nlast line")
    rows = ["".join(run.text for run in row) for row in overlay._rows()]
    assert rows == ["WWWW…", "last line"]


def _page(monkeypatch: pytest.MonkeyPatch, title: str, size: float) -> Any:
    """The figure page of a panel titled ``title`` beside a plain one, as saved."""
    saved: list[Any] = []
    save = mpl_figure.Figure.savefig

    def keep(self: Any, *a: Any, **k: Any) -> None:
        save(self, *a, **k)
        self.draw_without_rendering()
        r = self.canvas.get_renderer()
        ax = self.axes[0]
        saved[:] = [
            (
                ax.title.get_window_extent(r),
                ax._left_title.get_window_extent(r),
                float(ax._left_title.get_fontsize()),
                float(self.axes[1]._left_title.get_fontsize()),
                ax.get_window_extent(r),
                self.bbox,
            )
        ]

    monkeypatch.setattr(mpl_figure.Figure, "savefig", keep)
    data = {"time": [1, 2, 3], "values": [[1], [2], [3]], "labels": ["a"], "units": [""]}
    figure = {"dataset": {**data, "metadata": {}}, "width_in": 3.5, "height_in": 2.625}
    panels = [
        {"figure": {**figure, "title": t, "text_fonts": {"title": {"size": size}}}, "row": 0,
         "col": i}
        for i, t in enumerate((title, "plain"))
    ]
    client = TestClient(create_app())
    body = {"rows": 1, "cols": 2, "fmt": "png", "width_in": 3.5, "height_in": 2.625}
    reply = client.post("/api/export/figure-page", json={**body, "panels": panels})
    assert reply.status_code == 200
    return saved[0]


LONG = " ".join(["measured"] * 8)


@pytest.mark.parametrize(
    ("title", "size"),
    [("Sample A, film\nzero field", 24), (LONG + "\nsecond line", 10), ("\n".join([LONG] * 6), 24)],
)
def test_a_page_title_keeps_off_the_letter_and_within_its_panel(
    monkeypatch: pytest.MonkeyPatch, title: str, size: int
) -> None:
    box, letter, mine, other, frame, page = _page(monkeypatch, title, size)
    assert mine == other
    assert not box.overlaps(letter)
    assert box.y1 <= page.y1 + 0.5
    assert box.y1 - frame.y1 <= page.height / 3 + 8
    assert frame.height > 0.4 * page.height
    assert box.width > 0.5 * frame.width  # the panel's width is used, not one word a line
