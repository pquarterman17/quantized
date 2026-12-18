"""The Y range grows just enough for a star to stand outside its bracket (usability pass 41, U1)."""

from __future__ import annotations

from matplotlib.figure import Figure

from quantized.calc.figure_star_room import grow_for_stars


def _axes(bar_y: float, va: str) -> tuple[Figure, object]:
    fig = Figure(figsize=(3.5, 2.0), dpi=100)
    ax = fig.subplots()
    ax.set_xlim(0, 4)
    ax.set_ylim(0, 10)
    (ln,) = ax.plot([1, 1, 3, 3], [bar_y + 0.3, bar_y, bar_y, bar_y + 0.3], gid="page-bracket")
    ln.set_gid("page-bracket")
    t = ax.annotate("***", (2, bar_y), va=va, fontsize=8)
    t.set_gid("page-star")
    return fig, ax


def test_a_bottom_bracket_near_the_floor_lowers_the_limit() -> None:
    _fig, ax = _axes(0.2, "top")
    assert grow_for_stars(ax) is True
    assert ax.get_ylim()[0] < 0.0 and ax.get_ylim()[1] == 10.0


def test_a_top_bracket_near_the_ceiling_raises_the_limit() -> None:
    _fig, ax = _axes(9.8, "bottom")
    assert grow_for_stars(ax) is True
    assert ax.get_ylim()[1] > 10.0 and ax.get_ylim()[0] == 0.0


def test_room_enough_leaves_the_limits_alone() -> None:
    _fig, ax = _axes(5.0, "bottom")
    assert grow_for_stars(ax) is False
    assert ax.get_ylim() == (0.0, 10.0)


def test_a_log_axis_is_left_alone() -> None:
    _fig, ax = _axes(0.2, "top")
    ax.set_yscale("log")
    ax.set_ylim(0.1, 10)
    assert grow_for_stars(ax) is False


def test_a_star_near_the_frame_edge_is_clamped_inside_it() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg

    from quantized.calc.figure_star_place import install_star_placer

    fig, ax = _axes(5.0, "bottom")
    FigureCanvasAgg(fig)
    ax.texts[0].xy = (2.99, 5.0)  # at the right edge of the frame, under its bracket's span
    ax.texts[0].xyann = (2.99, 5.0)
    ax.set_xlim(0, 3.0)
    install_star_placer(ax)
    fig.canvas.draw()
    box = ax.texts[0].get_window_extent(fig.canvas.get_renderer())
    assert box.x1 <= ax.bbox.x1 + 1.0


def _nested_axes(inner: float, outer: float) -> tuple[Figure, object]:
    fig = Figure(figsize=(3.5, 2.4), dpi=100)
    ax = fig.subplots()
    ax.set_xlim(0, 4)
    ax.set_ylim(0, 10)
    for bar, lo, hi in ((inner, 1.0, 3.0), (outer, 0.5, 3.5)):
        (ln,) = ax.plot([lo, lo, hi, hi], [bar - 0.2, bar, bar, bar - 0.2], gid="page-bracket")
        ln.set_gid("page-bracket")
    t = ax.annotate("***", (2, inner + 0.1), va="bottom", fontsize=8)
    t.set_gid("page-star")
    return fig, ax


def test_a_nested_pair_too_close_for_its_stars_makes_the_figure_taller() -> None:
    from quantized.calc.figure_star_room import fit_star_room

    fig, ax = _nested_axes(4.0, 4.5)
    before = fig.get_figheight()
    fit_star_room(fig, ax, lambda: None)
    assert fig.get_figheight() > before
    assert ax.get_ylim() == (0.0, 10.0)  # the limits are the user's: the height grew, not the range


def test_a_nested_pair_with_room_leaves_the_figure_alone() -> None:
    from quantized.calc.figure_star_room import fit_star_room

    fig, ax = _nested_axes(3.0, 7.0)
    before = fig.get_figheight()
    fit_star_room(fig, ax, lambda: None)
    assert fig.get_figheight() == before
