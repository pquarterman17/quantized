"""The text notes of a figure (``annotations`` of the overrides), drawn on one axes.

Split out of ``calc.figure_overrides`` so the line figures and the statistics figures
(``calc.figure_stat_notes``) draw a note by the same code: its anchor dot, its frame, its font, its
corner and its look. Pure layer: mutates the given axes.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping, Sequence
from typing import Any

import matplotlib as mpl
from matplotlib.lines import Line2D

from quantized.calc.figure_fit_label import mark_fit_label
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_logguard import off_log
from quantized.calc.figure_note_frame import mark_corner_note
from quantized.calc.figure_note_look import frame_bbox, note_look_kwargs, with_look
from quantized.calc.figure_note_side import keep_label_inside
from quantized.calc.figure_note_text import corner_kwargs, corner_text, is_corner
from quantized.calc.figure_page_note import fit_note_to_figure, keep_on_page
from quantized.calc.figure_peak_labels import add_leader, mark_peak_label, offset_kwargs
from quantized.calc.figure_rich_notes import attach_note_runs, note_run_lines

__all__ = ["apply_annotations"]

_HEX_COLOUR = re.compile(r"#[0-9a-fA-F]{6}")


def apply_annotations(
    fig: Any,
    ax: Any,
    annotations: Sequence[Mapping[str, Any]],
    font_size: float,
    fit_labels: Collection[int] = (),
    ref_width_in: float = 6.0,
) -> None:
    """Draw every note of ``annotations`` on ``ax``; ``font_size`` (points) is a note's own size.

    ``fit_labels`` lists the notes (by index) that are generated fit labels still where the screen
    put them: each is set again for this figure's size (``calc.figure_fit_label``); ``ref_width_in``
    is the page width its own font size is meant for."""
    for i, raw_ann in enumerate(annotations):
        ann = with_look(raw_ann)  # the editor's nested look, as the flat keys
        # MAIN #18: a per-annotation `size` (points on the wire: the view->
        # override mapper converts the canvas px, the pointer tool's corner-handle
        # font-size resize) wins over the property panel's global
        # font_size override -- matches the screen, where each annotation's
        # OWN size (Annotation.size) always overrides the plot's base font.
        size = ann.get("size")
        ann_kw: dict[str, Any] = {}
        x, y = float(ann.get("x", 0.0)), float(ann.get("y", 0.0))
        if ann.get("anchor") != "page" and off_log(ax, x, y):
            continue  # no place on a log axis (F-505)
        if ann.get("anchor") == "page":
            # MAIN #21: page-anchored on screen (CANVAS fractions, x
            # rightward/y DOWNWARD -- see Annotation.anchor's doc) -> figure
            # fraction placement (x rightward/y UPWARD) rather than
            # axes-data coords, so the label stays pinned to the same page
            # position independent of the axes' data range. The Y AXIS IS
            # FLIPPED between the two conventions -- canvas y=0 is the top,
            # figure fraction y=0 is the bottom -- so `1 - y` is required,
            # not optional. Canvas fractions and matplotlib figure fractions
            # are NOT geometrically identical (the canvas includes the axes
            # margins at a different proportion than matplotlib's own
            # figure margins) -- this is deliberately Origin-parity-in-
            # spirit (pin to the page, stay put through zoom/pan), not
            # pixel-identical placement between screen and export.
            ann_kw["xycoords"] = "figure fraction"
            y = 1.0 - y
        frame = ann.get("frame")
        fontsize = float(size) if size else float(font_size)
        run_lines = note_run_lines(ann.get("rich"), str(ann.get("text", "")))  # colour / size / ...
        if frame and not run_lines:
            # MAIN #27 "text box": a bbox behind the annotation text (calc.figure_note_look).
            ann_kw["bbox"] = frame_bbox(frame, fontsize)
        # The canvas marks every annotation's anchor with a 3 px dot and sets
        # the label 6 px right of it, its bottom 2 px above (uplotOverlays'
        # annotationLayout); 1 CSS px = 0.75 pt.
        # `dot: false` (new plain text / text boxes) hides it, as on screen;
        # absent = dot, so every older figure keeps its look.
        # A corner note (an imported Origin text box) has neither: its top-left corner is the point.
        corner = is_corner(ann)
        dot_artist = None
        if ann.get("dot") is not False and not corner:
            dot_artist = _anchor_dot(fig, ax, i, x, y, page=ann.get("anchor") == "page")
        note_text = str(ann.get("text", ""))
        if corner:
            note_text = corner_text(note_text)
        # the text off its dot (an em offset), for a plain data note
        moved = None if corner or ann.get("anchor") == "page" else offset_kwargs(ann, fontsize)
        place: dict[str, Any] = (
            corner_kwargs(ann.get("corner"))
            if corner
            else moved or {"xytext": (4.5, 1.5), "textcoords": "offset points", "va": "bottom"}
        )
        colour = ann.get("color")
        if isinstance(colour, str) and _HEX_COLOUR.fullmatch(colour):  # an imported note's own
            ann_kw["color"] = colour
        note = ax.annotate(
            safe_mathtext_label(note_text),
            xy=(x, y),
            fontsize=fontsize,
            **place,
            **note_look_kwargs(ann),
            **ann_kw,
        )
        note._qz_note = True  # a curve of a further Y axis goes under it (figure_interleave)
        if corner:
            mark_corner_note(note)
            note._qz_pulled = ann.get("pulled") is True  # the import pulled it inside
            note._qz_framed = bool(frame)  # a note with a box of its own keeps it
            old = ann.get("origin_old_pt")
            if isinstance(old, (int, float)) and not isinstance(old, bool) and old > 0:
                note._qz_old_pt = float(old)  # figure_note_attach: arrows stay on its box
        auto = ann.get("auto")
        has_auto = isinstance(auto, (int, float)) and not isinstance(auto, bool)
        by_app = (moved is not None or has_auto) and not corner and ann.get("anchor") != "page"
        by_app = by_app and _anchored_inside(ax, x, y)
        if by_app:
            if isinstance(auto, (int, float)) and not isinstance(auto, bool):
                mark_peak_label(note, float(auto), dot_artist)  # laid out again at the end
            add_leader(ax, note)  # a thin line from the dot to the text, once they are apart
        if ann.get("anchor") == "page":
            # A page note is pinned to the page, so it is no part of the axes' layout: a long
            # fit-result line must not make tight_layout squeeze the plot to make room for it.
            note.set_in_layout(False)
            keep_on_page(fig, note, x, y)
        elif corner and not run_lines and _anchored_inside(ax, x, y):
            # A long text box on a small page. A box Origin anchored outside the frame stays
            # where Origin put it (figure_note_frame leaves it alone too).
            own = bool(size) or "origin_old_pt" in ann or bool(ann.get("look"))
            fit_note_to_figure(fig, note, own_size=own)
        elif not corner and not by_app and _anchored_inside(ax, x, y):
            keep_label_inside(note, dot=ann.get("dot") is not False)
        generated = i in fit_labels and corner and not run_lines and not size
        if generated and _anchored_inside(ax, x, y):
            # A generated fit label still where the screen put it: set again for THIS figure's size,
            # once the layout is final (``apply_layers`` -> ``place_marked_fit_labels``).
            mark_fit_label(note, fontsize, ref_width_in)
        if run_lines:
            attach_note_runs(note, run_lines, frame)  # the overlay draws the runs and the frame


def _anchored_inside(ax: Any, x: float, y: float) -> bool:
    """Whether the data point (x, y) lies inside the axes frame."""
    fx, fy = ax.transAxes.inverted().transform(ax.transData.transform((x, y)))
    return bool(0.0 <= fx <= 1.0 and 0.0 <= fy <= 1.0)


def _anchor_dot(fig: Any, ax: Any, i: int, x: float, y: float, *, page: bool) -> Line2D:
    """Annotation ``i``'s anchor dot, in the text colour: the canvas' 3 px dot
    (6 px across = 4.5 pt). ``add_artist`` rather than ``plot`` so an anchor
    outside the data never widens the autoscaled axes; ``gid`` names it in
    the SVG. A data anchor's dot is clipped to the frame, so a point zoomed out of
    view leaves no stray dot beside the axes; a page note's is not."""
    dot = Line2D(
        [x], [y], marker="o", markersize=4.5, linestyle="none",
        color=mpl.rcParams["text.color"], markeredgewidth=0,
        transform=fig.transFigure if page else ax.transData, clip_on=not page,
        gid=f"annotation_dot_{i}",
    )
    ax.add_artist(dot)
    return dot
