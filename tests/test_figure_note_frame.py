"""An imported note over its frame's edge is moved back inside (``calc.figure_note_frame``)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pytest

from quantized.calc.figure_note_frame import (
    keep_in_frame,
    keep_notes_in_frame,
    settle_box,
)
from quantized.calc.figure_notes import apply_annotations

FX = json.loads((Path(__file__).parent / "fixtures/wire/note_in_frame.json").read_text("utf8"))


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_wire_cases(case: dict) -> None:
    got = keep_in_frame(tuple(case["box"]), tuple(case["frame"]), case["px"], FX["pad"])
    if case["expect"] is None:
        assert got is None
    else:
        assert got == pytest.approx(case["expect"], abs=1e-6)


def _axes_with_note(y: float) -> tuple:
    fig = plt.figure(figsize=(3, 1.2), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    note = {"x": 0.02, "y": y, "text": "30 nm As deposited", "corner": True}
    apply_annotations(fig, ax, [note], 10.0)
    fig.canvas.draw()
    return fig, ax


def test_note_over_the_bottom_edge_is_moved_inside() -> None:
    fig, ax = _axes_with_note(0.05)
    r = fig.canvas.get_renderer()
    assert ax.texts[0].get_window_extent(r).y0 < ax.get_window_extent(r).y0  # crosses
    assert keep_notes_in_frame(fig) == 1
    assert ax.texts[0].get_window_extent(r).y0 >= ax.get_window_extent(r).y0
    assert ax.texts[0].xy == (0.02, 0.05)  # the saved place is not changed


def test_note_that_fits_or_starts_outside_is_untouched() -> None:
    fig, ax = _axes_with_note(0.8)
    assert keep_notes_in_frame(fig) == 0
    fig2, _ = _axes_with_note(-0.2)  # its corner is below the frame: where Origin put it
    assert keep_notes_in_frame(fig2) == 0


@pytest.mark.parametrize("case", FX["settle"], ids=lambda c: c["name"])
def test_settle_wire_cases(case: dict) -> None:
    got = settle_box(
        tuple(case["box"]), tuple(case["frame"]), [tuple(o) for o in case["obstacles"]], FX["pad"]
    )
    assert (list(got) if got else None) == case["expect"]


def test_two_notes_that_leave_one_legend_do_not_meet() -> None:
    """Both stood over the legend; both went to its left side, one on the other."""
    fig = plt.figure(figsize=(6, 2), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    for k in range(6):  # a tall legend: its left side is nearer than its lower edge
        ax.plot([0, 1], [0, k], label="4 mT")
    ax.legend(loc="upper right")
    at = {"Ru": 0.9, "Py": 0.84}
    notes = [{"x": x, "y": 0.995, "text": t, "corner": True} for t, x in at.items()]
    apply_annotations(fig, ax, notes, 10.0)
    fig.canvas.draw()
    keep_notes_in_frame(fig)
    r = fig.canvas.get_renderer()
    a, b = (t.get_window_extent(r) for t in ax.texts)
    assert not a.overlaps(b)
    assert not any(t.overlaps(ax.get_legend().get_window_extent(r)) for t in (a, b))


def test_a_legend_in_a_named_corner_gives_way_to_notes_that_fit() -> None:
    """Origin's legend stands above the frame; ours falls back to the corner, over the names of
    the bands. The names stand where Origin put them, so the legend moves."""
    fig = plt.figure(figsize=(6, 3), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    for k in range(4):
        ax.plot([0, 1], [0, k], label="4 mT")
    ax.legend(loc="upper right")
    names = {"Ru": 0.85, "Air": 0.92}
    notes = [{"x": x, "y": 0.96, "text": t, "corner": True} for t, x in names.items()]
    apply_annotations(fig, ax, notes, 10.0)
    fig.canvas.draw()
    at = [t.xyann for t in ax.texts]
    assert keep_notes_in_frame(fig) == 1
    r = fig.canvas.get_renderer()
    legend = ax.get_legend().get_window_extent(r)
    assert [t.xyann for t in ax.texts] == at
    assert not any(t.get_window_extent(r).overlaps(legend) for t in ax.texts)
    assert ax.get_window_extent(r).y0 <= legend.y0 and legend.x1 <= ax.get_window_extent(r).x1


def test_a_legend_with_a_place_of_its_own_stays_where_a_note_can_move() -> None:
    fig = plt.figure(figsize=(6, 3), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.plot([0, 1], [0, 1], label="4 mT")
    ax.legend(loc="upper left", bbox_to_anchor=(0.04, 0.96))
    apply_annotations(fig, ax, [{"x": 0.05, "y": 1.0, "text": "(b)", "corner": True}], 10.0)
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    at = ax.get_legend().get_window_extent(r).bounds
    keep_notes_in_frame(fig)
    legend = ax.get_legend().get_window_extent(r)
    assert legend.bounds == at
    assert not ax.texts[0].get_window_extent(r).overlaps(legend)


def test_a_note_over_the_edge_stays_near_its_own_place() -> None:
    """"Air" is moved in and meets "Ru": it goes under it, and the legend gives way to both. It
    went to the far side of the names, over another band."""
    fig = plt.figure(figsize=(6, 3), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    for k in range(4):
        ax.plot([0, 1], [0, k], label="4 mT")
    ax.legend(loc="upper right")
    names = {"Py": 0.9, "Ru": 0.94, "Air": 0.98}
    notes = [{"x": x, "y": 0.96, "text": t, "corner": True} for t, x in names.items()]
    apply_annotations(fig, ax, notes, 10.0)
    fig.canvas.draw()
    keep_notes_in_frame(fig)
    r = fig.canvas.get_renderer()
    _py, ru, air = (t.get_window_extent(r) for t in ax.texts)
    assert air.x0 > ru.x0 and air.y1 < ru.y0
    assert not air.overlaps(ax.get_legend().get_window_extent(r))


def test_a_note_and_the_legend_in_one_corner_do_not_overlap() -> None:
    fig = plt.figure(figsize=(3, 1.6), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.plot([0, 1], [0, 1], label="40 Oe")
    ax.legend(loc="upper right")
    apply_annotations(fig, ax, [{"x": 0.9, "y": 0.995, "text": "Air", "corner": True}], 10.0)
    fig.canvas.draw()
    keep_notes_in_frame(fig)
    r = fig.canvas.get_renderer()
    assert not ax.texts[0].get_window_extent(r).overlaps(ax.get_legend().get_window_extent(r))
    assert getattr(fig, "_qz_notes_refused", 0) == 0


def test_a_corner_just_outside_the_frame_line_is_moved_in() -> None:
    from quantized.calc.figure_note_frame import keep_in_frame

    frame = (100.0, 50.0, 400.0, 300.0)
    moved = keep_in_frame((97.0, 60.0, 30.0, 14.0), frame, 14.0, 3.0)
    assert moved is not None and moved[0] > 0
    assert keep_in_frame((60.0, 60.0, 30.0, 14.0), frame, 14.0, 3.0) is None  # well outside


@pytest.mark.parametrize("space", ["transAxes", "transFigure"])
def test_a_legend_put_back_by_the_fit_follows_the_export_dpi(space: str) -> None:
    """The fit tries places on a copy of the figure and replays its steps on the real one. The
    step that puts a legend back used the copy's own anchor, fixed at 100 dpi."""
    from quantized.calc.figure_legend_fit import _restore_op
    from quantized.calc.figure_legend_keep import anchor_of
    from quantized.calc.figure_probe import probe_of

    fig = plt.figure(figsize=(4, 3), dpi=100)
    ax = fig.add_axes((0.2, 0.2, 0.7, 0.7))
    ax.plot([0, 1], [0, 1], label="Hex")
    leg = ax.legend(loc="upper left", bbox_to_anchor=(0.4, 0.96), borderaxespad=0.0)
    leg.set_bbox_to_anchor((0.4, 0.96), getattr(fig if space == "transFigure" else ax, space))
    copy = probe_of(fig).axes[0].get_legend()
    _restore_op(0, 10.0, 1, copy._loc, anchor_of(copy))(fig)
    at = [leg.get_bbox_to_anchor().x0 / fig.bbox.width]
    fig.set_dpi(200)
    at.append(leg.get_bbox_to_anchor().x0 / fig.bbox.width)
    assert at[0] == pytest.approx(at[1])
