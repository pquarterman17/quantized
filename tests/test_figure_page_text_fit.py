"""A free page's panels and the text round them (numbers, titles, ``x10^4``, a second Y axis).

``page_rect`` is the plot area; its text stands outside it. A panel still at the box the app gave
it (``rect_auto``) is fitted so no text lands on another panel's or off the page; a panel the user
placed never moves, and a collision is said through ``figure_warnings`` naming the panels. The
tests MEASURE text boxes with matplotlib's renderer (``get_window_extent``) on the finished figure.
"""

from __future__ import annotations

from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_page as fp  # noqa: E402
from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: E402

INSET = (0.14, 0.06, 0.82, 0.74)  # the window's default box in a grid cell (lib/pageFreePlace.ts)


def _default(i: int, rows: int, cols: int) -> tuple[float, float, float, float]:
    r, c = divmod(i, cols)
    return (
        c / cols + INSET[0] / cols,
        r / rows + INSET[1] / rows,
        INSET[2] / cols,
        INSET[3] / rows,
    )


def _panels(
    n: int,
    cols: int,
    *,
    auto: bool,
    right_axis: bool = True,
    long: bool = False,
    mult: bool = False,
) -> tuple[list[fp.PagePanel], int]:
    rows = -(-n // cols)
    x = np.linspace(0, 10, 40)
    scale = 1e4 if mult else 1.0
    out = []
    for i in range(n):
        series = [("A", np.sin(x) * scale)]
        y2 = None
        if right_axis and i == 0:
            series.append(("B", np.cos(x) * 50 + 100))
            y2 = [False, True]
        out.append(
            fp.PagePanel(
                x=x,
                series=series,
                row=i // cols,
                col=i % cols,
                x_label="Temperature of the sample holder (K)" if long else "T (K)",
                y_label="Magnetic moment per formula unit (emu)" if long else "M (emu)",
                y2_mask=y2,
                y2_label="Resistance of the lead (Ohm)"
                if y2 and long
                else ("R (Ohm)" if y2 else ""),
                page_rect=_default(i, rows, cols),
                rect_auto=auto,
            )
        )
    return out, rows


def _texts(fig: Any) -> list[tuple[int, Any]]:
    """(panel index, window extent) of every drawn tick number, axis title, offset text and title;
    a second Y axis counts as its panel."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    owner: dict[tuple[float, ...], int] = {}
    for k, ax in enumerate(fig.axes):
        owner.setdefault(tuple(ax.get_position().bounds), k)
    out = []
    for ax in fig.axes:
        who = owner[tuple(ax.get_position().bounds)]
        for axis, lim in ((ax.xaxis, ax.get_xlim()), (ax.yaxis, ax.get_ylim())):
            if not axis.get_visible():
                continue
            lo, hi = sorted(lim)
            items = []
            for tick in axis.get_major_ticks():
                if lo <= tick.get_loc() <= hi:
                    items += [tick.label1, tick.label2]
            items += [axis.label, axis.get_offset_text()]
            for t in [*items, ax.title]:
                if t.get_visible() and t.get_text().strip():
                    out.append((who, t.get_window_extent(r)))
    return out


def _render(panels: list[fp.PagePanel], rows: int, cols: int, **kw: Any) -> tuple[Any, list[str]]:
    """The finished figure (captured before it is saved) and the warnings the render raised."""
    seen: dict[str, Any] = {}
    real = fp.savefig_bytes

    def grab(fig: Any, fmt: str, **k: Any) -> bytes:
        fig.canvas.draw()
        seen["fig"] = fig
        seen["pos"] = [tuple(a.get_position().bounds) for a in fig.axes]
        seen["texts"] = _texts(fig)
        seen["size"] = fig.bbox
        return real(fig, fmt, **k)

    fp.savefig_bytes = grab  # type: ignore[assignment]
    try:
        with collect_figure_warnings() as notes:
            fp.render_figure_page(panels, rows=rows, cols=cols, fmt="png", dpi=100, **kw)
    finally:
        fp.savefig_bytes = real  # type: ignore[assignment]
    return seen, list(notes)


def _problems(seen: dict[str, Any]) -> list[str]:
    page = seen["size"]
    texts = seen["texts"]
    bad = []
    for who, bb in texts:
        if bb.x0 < -0.5 or bb.y0 < -0.5 or bb.x1 > page.x1 + 0.5 or bb.y1 > page.y1 + 0.5:
            bad.append(f"panel {who} text off the page")
    for a in range(len(texts)):
        for b in range(a + 1, len(texts)):
            (wa, ba), (wb, bb) = texts[a], texts[b]
            if wa == wb:
                continue
            ox = min(ba.x1, bb.x1) - max(ba.x0, bb.x0)
            oy = min(ba.y1, bb.y1) - max(ba.y0, bb.y0)
            if ox > 0.5 and oy > 0.5:
                bad.append(f"panel {wa} text on panel {wb} text")
    return bad


CASES = [
    (n, cols, long, mult, right)
    for n, cols in ((1, 1), (2, 2), (3, 3), (4, 2), (5, 3), (6, 3))
    for long, mult, right in ((False, False, True), (True, False, True), (False, True, True))
]


@pytest.mark.parametrize(("n", "cols", "long", "mult", "right"), CASES)
def test_default_boxes_never_put_text_on_text_or_off_the_page(
    n: int, cols: int, long: bool, mult: bool, right: bool
) -> None:
    panels, rows = _panels(n, cols, auto=True, right_axis=right, long=long, mult=mult)
    seen, _notes = _render(panels, rows, cols)
    assert _problems(seen) == []


def test_default_boxes_on_a_90_mm_page_with_multipliers_are_clean() -> None:
    panels, rows = _panels(3, 3, auto=True, mult=True)
    seen, _ = _render(panels, rows, 3, width_in=90 / 25.4, height_in=2.0)
    assert _problems(seen) == []


def test_the_reported_page_was_colliding_before_and_is_not_now() -> None:
    """Three panels, the first with a right axis, free placement: on a placed page (the saved-page
    case, no flag) the text gives way, and it says so; the boxes marked default move instead."""
    placed, rows = _panels(3, 3, auto=False)
    seen_placed, notes = _render(placed, rows, 3)
    assert any("made smaller" in n for n in notes) and _problems(seen_placed) == []
    fitted, rows = _panels(3, 3, auto=True)
    seen_fitted, _ = _render(fitted, rows, 3)
    assert _problems(seen_fitted) == []


def test_a_placed_panel_stays_in_its_place_and_its_title_is_not_cut_by_the_edge() -> None:
    """On a crowded page a frame may give a little of itself beside a gap (at most 15 %), never
    leave the box it was put in. Panel (a) has too little room at the page's own edge, which cut
    its Y title in half: the text gets smaller and the frame gives."""
    panels, rows = _panels(3, 3, auto=False)
    seen, notes = _render(panels, rows, 3, width_in=3.5, height_in=2.0)
    for p in panels:
        assert p.page_rect
        x, y, w, h = p.page_rect
        assert any(
            x - 1e-9 <= a and a + c <= x + w + 1e-9 and c >= 0.85 * w - 1e-9
            and np.allclose((b, d), (1 - y - h, h), atol=1e-9)
            for a, b, c, d in seen["pos"]
        )
    assert not any("run past" in n for n in notes)
    assert min(b.x0 for i, b in seen["texts"] if i == 0) > -1.0


def test_a_placed_panel_at_the_very_edge_says_what_ran_off() -> None:
    panels, rows = _panels(2, 2, auto=False)
    edge = fp.PagePanel(**{**panels[0].__dict__, "page_rect": (0.005, 0.06, 0.36, 0.74)})
    panels[1] = fp.PagePanel(**{**panels[1].__dict__, "y_label": "Loss (W)"})
    _, notes = _render([edge, panels[1]], rows, 2, width_in=3.5, height_in=2.0)
    assert any("panel (a) run past the page's left edge" in n for n in notes)
    assert any("1 axis title (y of panel (a)) left out" in n for n in notes)  # not half of it


def test_a_placed_collision_names_both_panels() -> None:
    panels, _ = _panels(2, 2, auto=False, long=True)
    # two frames 1 % of the page apart on a 90 mm page, the first with a right axis: nothing the
    # text rule may do (smaller text, dropped numbers) makes its right axis clear of the second
    tight = [
        fp.PagePanel(**{**p.__dict__, "page_rect": r})
        for p, r in zip(panels, [(0.15, 0.1, 0.30, 0.7), (0.45, 0.1, 0.45, 0.7)], strict=True)
    ]
    seen, notes = _render(tight, 1, 2, width_in=90 / 25.4, height_in=2.0)
    kept = [tuple(round(v, 6) for v in b) for b in seen["pos"]]
    assert (0.15, round(1 - 0.1 - 0.7, 6), 0.3, 0.7) in kept  # not moved
    assert (0.45, round(1 - 0.1 - 0.7, 6), 0.45, 0.7) in kept
    # still on the next panel's frame at the smallest text: kept where placed, and said:
    said = " ".join(notes)
    assert "panel (a) and panel (b) overlap" in said


def test_only_the_flagged_panels_are_fitted() -> None:
    panels, rows = _panels(3, 3, auto=True)
    first = fp.PagePanel(**{**panels[0].__dict__, "rect_auto": False})  # the user placed this one
    mixed = [first, *panels[1:]]
    seen, _ = _render(mixed, rows, 3)
    a = panels[0].page_rect
    assert a is not None
    # its own box, less what brings its Y title onto the page (at most 15 %)
    x, y, w, h = a
    assert any(
        x - 1e-9 <= p and p + q <= x + w + 1e-9 and q >= 0.85 * w - 1e-9
        and np.allclose((b, d), (1 - y - h, h), atol=1e-9)
        for p, b, q, d in seen["pos"]
    )


def _stack(w_in: float) -> tuple[list[fp.PagePanel], float]:
    """Two panels one above the other, frames touching (an imported Origin stack), x title on
    the lower one only, y axis 0..6 / 0..6 so their end numbers meet."""
    x = np.linspace(0, 9, 10)
    out = []
    for i, r in enumerate([(0.11, 0.04, 0.81, 0.43), (0.11, 0.47, 0.81, 0.43)]):
        out.append(
            fp.PagePanel(
                x=x,
                series=[("A", x * 0.4 + 1)],
                row=i,
                col=0,
                page_rect=r,
                x_label="Time (s)",
                y_label="Alpha" if i == 0 else "Beta",
                hide_x=i == 0,
                overrides={"y_lim": [0, 6], "x_lim": [0, 10]},
            )
        )
    return out, w_in * 0.72


@pytest.mark.parametrize("w_in", [4.5, 6.0, 8.0])
def test_touching_panels_share_their_end_numbers_and_nothing_is_cut(w_in: float) -> None:
    panels, h = _stack(w_in)
    seen, _ = _render(panels, 2, 1, width_in=w_in, height_in=h)
    assert _problems(seen) == []
    # the frames did not move
    assert any(np.allclose(p, (0.11, 1 - 0.47 - 0.43, 0.81, 0.43)) for p in seen["pos"])


def test_a_page_with_nothing_wrong_is_left_exactly_as_it_was() -> None:
    from quantized.calc import figure_page_text_fit as fpt

    panels, h = _stack(8.0)
    seen, notes = _render(panels, 2, 1, width_in=8.0, height_in=h * 1.4)
    fig = seen["fig"]
    before = [lab.get_visible() for ax in fig.axes for lab in ax.get_yticklabels()]
    assert fpt.settle_text(fig, panels, lambda _p: 1 / 0, 0.65, 0.05) is fig  # no redraw asked
    fpt.hide_touching_ticks(fig)
    assert [lab.get_visible() for ax in fig.axes for lab in ax.get_yticklabels()] == before


def test_multipliers_and_letters_do_not_overlap_on_a_90_mm_page() -> None:
    panels, rows = _panels(3, 3, auto=True, mult=True)
    seen, _ = _render(panels, rows, 3, width_in=90 / 25.4, height_in=2.0)
    fig = seen["fig"]
    r = fig.canvas.get_renderer()
    marks = []  # every multiplier and every letter, whole page
    for ax in fig.axes:
        for lab in (ax.xaxis.get_offset_text(), ax.yaxis.get_offset_text(), *ax.texts):
            if lab.get_visible() and lab.get_text().strip():
                marks.append(lab.get_window_extent(r))
    for a in range(len(marks)):
        for b in range(a + 1, len(marks)):
            ox = min(marks[a].x1, marks[b].x1) - max(marks[a].x0, marks[b].x0)
            oy = min(marks[a].y1, marks[b].y1) - max(marks[a].y0, marks[b].y0)
            assert not (ox > 0.5 and oy > 0.5)


def test_a_stack_too_close_to_the_page_edge_says_so_instead_of_cutting_silently() -> None:
    panels, h = _stack(3.5)
    seen, notes = _render(panels, 2, 1, width_in=3.5, height_in=h)
    if _problems(seen):
        assert any("bottom edge" in n and "panel (b)" in n for n in notes)


@pytest.mark.parametrize("right_axis", [False, True])
@pytest.mark.parametrize(("n", "cols"), [(1, 1), (2, 2), (3, 3), (4, 2), (5, 3), (6, 3), (6, 2)])
def test_default_plot_areas_in_a_row_are_equally_wide_and_in_a_column_equally_tall(
    n: int, cols: int, right_axis: bool
) -> None:
    panels, rows = _panels(n, cols, auto=True, right_axis=right_axis)
    seen, _ = _render(panels, rows, cols)
    frames = sorted({tuple(np.round(b, 6)) for b in seen["pos"]})  # a twin shares its panel's box
    assert len(frames) == n
    for a in frames:
        for b in frames:
            if min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]) > 0.5 * min(a[3], b[3]):
                assert a[2] == pytest.approx(b[2], abs=2e-6)  # one row: one width
            if min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]) > 0.5 * min(a[2], b[2]):
                assert a[3] == pytest.approx(b[3], abs=2e-6)  # one column: one height


def test_a_placed_panel_keeps_its_own_size_among_equalized_defaults() -> None:
    panels, rows = _panels(3, 3, auto=True)
    odd = fp.PagePanel(
        **{**panels[2].__dict__, "page_rect": (0.70, 0.1, 0.2, 0.7), "rect_auto": False}
    )
    seen, _ = _render([*panels[:2], odd], rows, 3)
    widths = sorted(round(b[2], 6) for b in {tuple(np.round(b, 6)) for b in seen["pos"]})
    assert 0.2 in widths  # the placed one is exactly as placed
    assert len({w for w in widths if w != 0.2}) == 1  # the two defaults agree
