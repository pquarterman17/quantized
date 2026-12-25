"""The box lines of a layer that are not axis lines: its frame and the "opposite" lines (F-1531).

``layer.x|y.showAxes`` (:mod:`opju_axis_lines`) is not the only thing that draws a side of the plot
box. Two more switches of the layer record do, and a page with either looks boxed although
``showAxes`` says two sides:

* **Show frame** (Origin's View menu, Show, Frame; ``Display/ShowFrame``): bit ``0x08`` of byte 138.
  All four sides are drawn as a plain line;
* **Opposite line** (Axis dialog, Grids tab, "Additional lines: Opposite"; format tree
  ``Axes/<X|Y>/Additional/OppositeLine``): bit ``0x40`` of byte 45 (X) and 88 (Y), the bytes whose
  bit ``0x08`` is the reverse switch (F-340). The side across from the axis is drawn as a line.

The bytes are the ``.opj`` layer block's and the expanded ``.opju`` layer record's alike. Neither
line has ticks. Proven against Origin 2026b's own format tree, layer by layer (ledger F-1531).

A layer whose record is not proven says no sides at all: the box the app draws by itself stays.

**A layer without plots** over the same frame is not imported, yet Origin draws its axes: a page
made as "bottom X + left Y" with an empty "top X + right Y" layer on it is boxed. Its sides go to
the layer that is imported (:func:`lend_box_sides`), as lines without ticks.
"""

from __future__ import annotations

from typing import Any

__all__ = ["FRAME_RECORD", "lend_box_sides", "with_box_lines"]

_FRAME_OFFSET, _FRAME = 138, 0x08
_AXIS_OFFSET, _OPPOSITE = {"x": 45, "y": 88}, 0x40
_SIDES = {"x": ("bottom", "top"), "y": ("left", "right")}
FRAME_RECORD = _FRAME_OFFSET + 1  # bytes of the layer record this module reads
_NO_TICKS = {"major": "none", "minor": "none"}


def with_box_lines(flags: dict[str, Any], layer: bytes | None) -> dict[str, Any]:
    """``flags`` (``axis_sides``, ``tick_sides``, ``tick_marks`` of one layer) with the sides that
    only the frame or an opposite line draws added to ``axis_sides``, and said to have no ticks."""
    sides = flags.get("axis_sides")
    if sides is None:
        return flags
    out = {k: v for k, v in flags.items() if k != "axis_sides"}
    if layer is None or len(layer) < FRAME_RECORD:
        return out
    framed = bool(layer[_FRAME_OFFSET] & _FRAME)
    drawn: list[str] = []
    ticks, marks = dict(flags.get("tick_sides", {})), dict(flags.get("tick_marks", {}))
    for axis, (near, far) in _SIDES.items():
        own = [side for side in (near, far) if side in sides]
        added = framed or bool(own and layer[_AXIS_OFFSET[axis]] & _OPPOSITE)
        drawn += [near, far] if added else own
        if added and near in own and far not in own:
            ticks[axis] = {"ticks": False}
        elif added and not own:
            marks[axis] = dict(_NO_TICKS)
    if len(drawn) < 4:
        out["axis_sides"] = drawn
    return {
        **out,
        **({"tick_sides": ticks} if ticks else {}),
        **({"tick_marks": marks} if marks else {}),
    }


def _lent(fig: dict[str, Any], empty: list[dict[str, Any]]) -> dict[str, Any]:
    sides = fig["axis_sides"]
    drawn = {s for e in empty for s in e.get("axis_sides", sum(_SIDES.values(), ()))} | set(sides)
    if drawn == set(sides):
        return fig
    out = {k: v for k, v in fig.items() if k != "axis_sides"}
    ticks = dict(fig.get("tick_sides") or {})
    for axis, (near, far) in _SIDES.items():
        if near in sides and far in drawn and far not in sides:
            ticks[axis] = {"ticks": False}
    if len(drawn) < 4:
        out["axis_sides"] = [s for pair in _SIDES.values() for s in pair if s in drawn]
    return {**out, "tick_sides": ticks} if ticks else out


def lend_box_sides(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with the sides of a layer without plots added to the layers of its page that lie on
    the same frame. An empty layer whose own sides are not proven keeps the box closed."""
    empty: dict[tuple[Any, str], list[dict[str, Any]]] = {}
    for f in figs:
        if not (f.get("curves") or f.get("curve_sheet_omitted") or f.get("map")) and f.get("frame"):
            empty.setdefault((f.get("name"), str(f["frame"])), []).append(f)
    out = []
    for f in figs:
        over = empty.get((f.get("name"), str(f.get("frame"))), [])
        mine = "axis_sides" in f and f.get("curves")
        out.append(_lent(f, over) if over and mine else f)
    return out
