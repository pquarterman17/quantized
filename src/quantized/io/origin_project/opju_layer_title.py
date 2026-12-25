"""The graph title a ``.opju`` layer shows ABOVE its frame (F-1610).

Origin's ``_TITLE`` object, and a text box typed there, is a caption attached to the layer whose
box stands over the frame. The note reader leaves it listed: it lies in the band of the top tick
labels (``opju_text_marks._in_tick_band``), where a positioned note is not drawn. The app has a
field for such a text, the plot title (``plot_title``), which it draws above the frame itself, so
no position has to be matched.

**What is a title** (each read from the object's unpacked record, ``opju_text_records``; no
object or file name is a condition): shown, attached to the layer (mode 0), not rotated, its box
wholly above the frame and no further from it than twice its own height, centred on the frame to
``_OFF_CENTRE`` of its width, and plain text (a ``%(`` or ``$(`` reference, a legend sample or an
escape the sanitiser cannot draw reads nothing). A layer with two such boxes reads none.

**A note already placed wins.** Some such boxes are placed where Origin has them
(``annotation_marks``, F-1150), with their own colour and fill; those stay notes and give no
title, or the text would be drawn twice.

**Where it goes.** A page whose shown layers share one frame opens as one plot: its one title goes
to the first of them (``plot_title``), unless a page decoder already set one. A page of separate
panels has no per-panel title field, so each panel's title is pinned above that panel
(``page_notes``, the pinned labels of F-366).

Pure library: bytes and figure dicts in, figure dicts out.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Sequence
from typing import Any

from quantized.io.origin_project.opju_text_frames import _NOT_TEXT, _lines, _plain
from quantized.io.origin_project.opju_text_marks import _ABOVE, _LEFT, _kind
from quantized.io.origin_project.opju_text_records import text_look, text_records
from quantized.io.origin_project.origin_richtext import clean_richtext

__all__ = ["assign_layer_titles", "layer_title"]

_KEY = "_layer_title"  # the figure's title candidate, popped by ``assign_layer_titles``
_OFF_CENTRE = 0.12  # of the frame's width, between the box centre and the frame centre
# a text linked to a cell (`[Book]Sheet!F[9]`): the stored string is the link, not what is shown
_LINK = re.compile(r"\[[^\]]+\][^!\s]*!")
_OVERLAP = 0.02  # of the frame's height the box may reach into it (rounding of the stored size)


def _is_caption(line: str) -> bool:
    return _plain(line) and "\\l(" not in line and not _LINK.search(line)


def layer_title(
    b: bytes, start: int, end: int, frame: Sequence[int] | None
) -> dict[str, dict[str, Any]]:
    """``{"_layer_title": {...}}`` for a layer window, ``{}`` when it shows no title."""
    if frame is None:
        return {}
    width, height = frame[2] - frame[0], frame[3] - frame[1]
    if width <= 0 or height <= 0:
        return {}
    found: list[dict[str, Any]] = []
    for r in text_records(b, start, end, system=True):
        kind, size = _kind(r), r.size
        kind = "mc" if kind == "cc" else kind  # anchor 0, centred: the box centre
        if r.hidden or r.attach != 0 or r.rotation != 0 or kind is None or size is None:
            continue
        if r.name.lower() == "legend" or _NOT_TEXT.match(r.name):
            continue
        wf, hf = size[0] / width, size[1] / height
        left, top = r.a - _LEFT[kind] * wf, r.b - _ABOVE[kind] * hf
        above = -3 * hf <= top and top + hf <= _OVERLAP
        if not (above and abs(left + wf / 2 - 0.5) <= _OFF_CENTRE):
            continue
        lines = _lines(r.text or "")
        if not lines or not all(_is_caption(t) for t in lines):
            continue
        text = "\n".join(s for t in lines if (s := clean_richtext(t).strip()))
        if text:
            found.append({"text": text, "u": round(left, 6), "v": round(top, 6), **text_look(r)})
    return {_KEY: found[0]} if len(found) == 1 else {}


def _words(text: str) -> str:
    return " ".join(text.split())


def assign_layer_titles(figures: list[dict[str, Any]], hidden: Collection[int] = ()) -> None:
    """Pop every figure's candidate and place it (module docstring). ``hidden``: the positions in
    ``figures`` of the layers Origin does not draw."""
    pages: dict[str, list[tuple[dict[str, Any], dict[str, Any] | None, bool]]] = {}
    for i, f in enumerate(figures):
        title = f.pop(_KEY, None)
        shown = i not in hidden and not f.get("off_page")
        pages.setdefault(f["name"], []).append((f, title, shown))
    for layers in pages.values():
        on_page = [(f, t) for f, t, shown in layers if shown]
        placed = {_words(m["text"]) for f, _ in on_page for m in f.get("annotation_marks", ())}
        titled = [(f, t) for f, t in on_page if t is not None and _words(t["text"]) not in placed]
        if not titled:
            continue
        frames = [f.get("frame") for f, _ in on_page]
        if all(fr == frames[0] for fr in frames):
            host = on_page[0][0]
            if len({t["text"] for _, t in titled}) == 1 and not host.get("plot_title"):
                host["plot_title"] = titled[0][1]["text"]
            continue
        for f, t in titled:
            f.setdefault("page_notes", []).append(dict(t))
