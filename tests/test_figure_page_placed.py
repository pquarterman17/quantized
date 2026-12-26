"""Panels a user placed by hand stay exactly where they are, also where they lie on each other: no
text or legend goes missing for a page plan (``calc.figure_page_plan``), and the page names the
panels that are in each other's way."""

from __future__ import annotations

import random
import re
from collections.abc import Sequence
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_page as fp  # noqa: E402
from quantized.calc.figure_page_compose import DrawnPage, PageSpec, draw_page  # noqa: E402
from quantized.calc.figure_page_shown import Shown, shown_on  # noqa: E402
from quantized.calc.figure_reduction import reduction  # noqa: E402
from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: E402

Rect = tuple[float, float, float, float]
_T = np.linspace(0, 10, 11)
_KINDS: dict[str, dict[str, Any]] = {
    "one": {"series": [("Value (a.u.)", 1 + 0.36 * _T)], "x_label": "Time (s)",
            "y_label": "Value (a.u.)"},
    "cross": {"series": [("Alpha", 1 + 0.36 * _T), ("Beta", 4.6 - 0.33 * _T)],
              "x_label": "Time (s)", "y_label": "Alpha", "y2_mask": [False, True],
              "y2_label": "R (Ohm)"},
    "rise": {"x": 20 * _T, "series": [("Resistance (ohm)", 0.1 + 0.1 * _T + 0.024 * _T**2),
                                      ("Voltage (V)", 0.01 + 0.02 * _T + 0.004 * _T**2)],
             "x_label": "Temperature (K)", "y_label": "Resistance (ohm)",
             "y2_mask": [False, True], "y2_label": "Voltage (V)"},
}


def _panel(kind: str, col: int, rect: Rect, *, legend: bool = True, **k: Any) -> fp.PagePanel:
    look = {"legend": {"show": legend, "loc": "auto"}, "grid": True,
            "spines": {"top": True, "right": True}}
    return fp.PagePanel(
        **{"x": _T, **_KINDS[kind], "row": 0, "col": col, "page_rect": rect, "overrides": look, **k}
    )


def _drawn(
    monkeypatch: pytest.MonkeyPatch, panels: list[fp.PagePanel], size: tuple[float, float]
) -> tuple[DrawnPage, list[str], tuple[Shown, Shown], tuple[int, int]]:
    """The page as it is exported and the messages; what a reader sees on it and on the same page
    without any plan, and the count of legends in sight on the two."""
    held: list[DrawnPage] = []
    seen: list[Shown] = []
    legends: list[int] = []
    real = fp.plan_page

    def both(spec: PageSpec, ordered: Sequence[fp.PagePanel], w: float, h: float) -> DrawnPage:
        for page in (real(spec, ordered, w, h), draw_page(spec, ordered, w, h)):
            held.append(page)
            seen.append(shown_on(page.fig))
            legends.append(_legends_seen(page.fig))
        return held[0]

    monkeypatch.setattr(fp, "plan_page", both)
    with collect_figure_warnings() as said:
        fp.render_figure_page(
            panels, rows=3, cols=len(panels), fmt="png", dpi=60, width_in=size[0],
            height_in=size[1])
    return held[0], list(said), (seen[0], seen[1]), (legends[0], legends[1])


def _in_place(page: DrawnPage, panels: Sequence[fp.PagePanel], size: tuple[float, float]) -> None:
    """Every panel with a typed place is drawn exactly there."""
    fig, k = page.fig, reduction(page.fig)
    places = {
        tuple(np.round([b.x0, 1 - b.y1, b.width, b.height], 5))
        for b in (ax.get_position() for ax in fig.qz_page_axes[0])
    }
    for p in panels:
        if not p.rect_auto:
            assert tuple(np.round(p.page_rect, 5)) in places  # type: ignore[arg-type]
    assert fig.get_size_inches() * k == pytest.approx(size)


def _legends_seen(fig: Any) -> int:
    """The legends that no later panel covers."""
    r, n = fig.canvas.get_renderer(), 0
    for ax in fig.qz_page_axes[0]:
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            box = legend.get_window_extent(r).padded(-1.0)
            over = [a for a in fig.qz_page_axes[0] if a.get_zorder() > ax.get_zorder()]
            n += not any(box.overlaps(a.get_window_extent(r)) for a in over)
    return n


THREE = [
    _panel("one", 0, (0.08, 0.06, 0.4, 0.74), legend=False),
    _panel("cross", 1, (0.5, 0.06, 0.4, 0.74)),
    _panel("rise", 2, (0.7133, 0.06, 0.2733, 0.74), rect_auto=True),
]


def test_a_panel_that_lies_on_a_placed_one_moves_nothing_and_hides_no_legend(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    page, said, (now, was), legends = _drawn(monkeypatch, THREE, (6.0, 4.0))
    _in_place(page, THREE, (6.0, 4.0))
    assert np.allclose(now.frames, was.frames, atol=0.75)
    assert legends[0] == 2  # (b)'s beside (c), not under it
    under = page.fig.qz_page_axes[0][2]
    r = page.fig.canvas.get_renderer()
    letter = next(t for t in under.texts if t.get_text() == "(c)")
    legend = under.get_legend().get_window_extent(r)
    assert not legend.overlaps(letter.get_window_extent(r))
    # what is wrong is said with the panels' names, and that they are to be moved
    text = " ".join(said)
    assert re.search(r"panel \([ab]\)", text, re.IGNORECASE)
    assert "Panel (b) and panel (c) overlap" in text and "Move them apart" in text
    assert "so that it fits" not in text and "larger page" not in text


def _random_page(seed: int) -> tuple[list[fp.PagePanel], tuple[float, float]]:
    """2 to 4 panels in a row or a column: apart, touching, overlapping, or one inside another."""
    rnd = random.Random(seed)
    how, n = ("apart", "touching", "overlapping", "inset")[seed % 4], rnd.choice([2, 3, 3, 4])
    lo, hi = {"apart": (0.08, 0.2), "touching": (0.0, 0.03), "overlapping": (-0.15, -0.03),
              "inset": (0.05, 0.15)}[how]
    gap, tall = rnd.uniform(lo, hi), n < 4 and rnd.random() < 0.3
    gap = min(gap, 0.5 / (n - 1))
    side = (0.85 - gap * (n - 1)) / n
    panels: list[fp.PagePanel] = []
    for i in range(n):
        at = 0.1 + i * (side + gap)
        rect: Rect = (0.12, 0.8 * at, 0.75, 0.8 * side) if tall else (at, 0.05, side, 0.7)
        if how == "inset" and i == n - 1:
            x, y, w, h = panels[0].page_rect  # type: ignore[misc]
            rect = (x + 0.4 * w, y + 0.2 * h, 0.42 * w, 0.42 * h)
        names = {"y_label": "Magnetic moment per cell (emu)"} if rnd.random() < 0.3 else {}
        panels.append(
            _panel(rnd.choice([*_KINDS]), i, rect, legend=rnd.random() < 0.7,
                   rect_auto=i > 0 and rnd.random() < 0.3, **names))
    return panels, (rnd.choice([3.5, 5.0, 7.0]), rnd.choice([2.5, 3.5, 5.0]))


@pytest.mark.parametrize("seed", range(30))
def test_a_page_with_placed_panels_only_gains(monkeypatch: pytest.MonkeyPatch, seed: int) -> None:
    panels, size = _random_page(seed)
    page, said, (now, was), legends = _drawn(monkeypatch, panels, size)
    _in_place(page, panels, size)
    assert np.allclose(now.frames, was.frames, atol=0.75)
    assert not {n for n in was.names - now.names if not n[1]}  # letters and legend entries
    for i, axis, _ in was.names:  # a title may come back whole, never go
        assert not axis or any(n[:2] == (i, axis) for n in now.names)
    assert all(now.numbers[k] >= n for k, n in was.numbers.items())
    assert now.touching <= was.touching
    assert legends[0] >= legends[1]
    text = " ".join(said)
    assert "larger page" not in text
    assert not (now.touching and "so that it fits" in text)


def test_an_axis_with_room_for_one_number_shows_its_name_instead(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    x = np.linspace(0, 2, 30)
    panels = [
        fp.PagePanel(
            x=x, series=[("R", 1000 * np.exp(-x))], row=i // 3, col=i % 3, y_log=True,
            x_label="Temperature (K)", y_label="Resistance (Ohm)",
            page_rect=(0.13 + 0.29 * (i % 3), 0.05 + 0.29 * (i // 3), 0.24, 0.24),
        )
        for i in range(9)
    ]
    with monkeypatch.context() as m:
        page, said, _, _ = _drawn(m, panels, (3.5, 2.625))
    axis = page.fig.qz_page_axes[0][4].yaxis  # the middle panel
    assert axis.label.get_visible() and "Resistance" in axis.label.get_text()
    assert not [t for t in axis.get_ticklabels() if t.get_visible() and t.get_text()]
    assert any("numbers of" in s and "(e)" in s for s in said)
