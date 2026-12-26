"""The title a ``.opju`` page shows ABOVE a layer's frame (F-1610, F-1614).

Origin's ``_TITLE`` object, and a text box typed there, is a caption whose box stands over a
frame of the page. The note reader leaves it listed: it lies in the band of the top tick labels
(``opju_text_marks._in_tick_band``), where a positioned note is not drawn. The app has a field for
such a text, the plot title (``plot_title``) of the layer under it, which it draws above that
plot itself: a page of panels draws one above each panel.

**What is a caption** (each read from the object's unpacked record, ``opju_text_records``; no
object or file name is a condition): shown, attached to a layer (mode 0), not rotated, and plain
text (a ``%(`` or ``$(`` reference, a legend sample or an escape the sanitiser cannot draw reads
nothing).

**Whose title it is** is a matter of where it stands, not of the layer that holds the object: one
layer often holds the captions of the whole page (``42PO``: "10 Hz" and "390 Hz" are both objects
of layer 1). A caption is the title of the frame it stands wholly above, no further from it than
twice its own height, centred on it to ``_OFF_CENTRE`` of the frame's width. Over a frame that is
not its own layer's it must also be no wider than that frame (a heading over the page is no
panel's title) and clear of its own layer's frame (a text inside it is that layer's note). A frame
under two different captions gets none.

**A note already placed wins** on its own layer's frame: some such boxes are placed where Origin
has them (``annotation_marks``, F-1150), with their own colour and fill; those stay notes and give
no title, or the text would be drawn twice. A note above ANOTHER layer's frame lies off its own
plot, where no panel can draw it: it becomes that frame's title.

The title goes to the first shown layer of its frame, with the font size its record states
(``text_pt.plot_title``, points of the page as the axis titles' are), unless a page decoder already
set one.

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

_KEY = "_layer_title"  # the figure's captions, popped by ``assign_layer_titles``
_SAME_FRAME = 0.9  # two layers on one frame, as the app counts them (``framesCoincide``)
_OFF_CENTRE = 0.12  # of the frame's width, between the box centre and the frame centre
# a text linked to a cell (`[Book]Sheet!F[9]`): the stored string is the link, not what is shown
_LINK = re.compile(r"\[[^\]]+\][^!\s]*!")
_OVERLAP = 0.02  # of the frame's height the box may reach into it (rounding of the stored size)


def _is_caption(line: str) -> bool:
    # ``%(n)`` is the name of curve n: only a legend row resolves it, a title would show the code
    return _plain(line) and "%(" not in line and "\\l(" not in line and not _LINK.search(line)


def layer_title(
    b: bytes, start: int, end: int, frame: Sequence[int] | None
) -> dict[str, list[dict[str, Any]]]:
    """``{"_layer_title": [caption, ...]}``: the captions a layer window holds (module docstring),
    each with its ``box`` (left, top, right, bottom in page units); ``{}`` when it holds none."""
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
        lines = _lines(r.text or "")
        if not lines or not all(_is_caption(t) for t in lines):
            continue
        text = "\n".join(s for t in lines if (s := clean_richtext(t).strip()))
        left = frame[0] + r.a * width - _LEFT[kind] * size[0]
        top = frame[1] + r.b * height - _ABOVE[kind] * size[1]
        if text:
            box = (left, top, left + size[0], top + size[1])
            found.append({"text": text, "box": box, **text_look(r)})
    return {_KEY: found} if found else {}


def _words(text: str) -> str:
    return " ".join(text.split())


Box = tuple[float, float, float, float]


def _frame_box(fig: dict[str, Any]) -> Box | None:
    fr = fig.get("frame")
    box = (fr["left"], fr["top"], fr["right"], fr["bottom"]) if fr else None
    return box if box and box[2] > box[0] and box[3] > box[1] else None


def _shared(a: Box, b: Box) -> float:
    """The part of the smaller frame the two have in common, over the larger one's area."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    areas = [(q[2] - q[0]) * (q[3] - q[1]) for q in (a, b)]
    return w * h / max(areas) if w > 0 and h > 0 else 0.0


def _stands_over(box: Box, frame: Box) -> bool:
    height, width = box[3] - box[1], frame[2] - frame[0]
    return (
        frame[1] - 3 * height <= box[1]
        and box[3] <= frame[1] + _OVERLAP * (frame[3] - frame[1])
        and abs((box[0] + box[2]) / 2 - (frame[0] + frame[2]) / 2) <= _OFF_CENTRE * width
    )


def _fits_another(box: Box, own: Box, frame: Box) -> bool:
    """A caption of the layer framed ``own`` may head another layer's ``frame``."""
    apart = box[2] <= own[0] or box[0] >= own[2] or box[3] <= own[1] or box[1] >= own[3]
    return apart and box[2] - box[0] <= frame[2] - frame[0]


def assign_layer_titles(figures: list[dict[str, Any]], hidden: Collection[int] = ()) -> None:
    """Pop every figure's captions and give each frame its title (module docstring). ``hidden``:
    the positions in ``figures`` of the layers Origin does not draw."""
    pages: dict[str, list[tuple[dict[str, Any], list[dict[str, Any]]]]] = {}
    for i, f in enumerate(figures):
        captions = f.pop(_KEY, [])
        if i not in hidden and not f.get("off_page"):
            pages.setdefault(f["name"], []).append((f, captions))
    for layers in pages.values():
        _assign_page(layers)


def _assign_page(layers: list[tuple[dict[str, Any], list[dict[str, Any]]]]) -> None:
    hosts: list[tuple[Box, dict[str, Any]]] = []  # each frame of the page, with its first layer
    for f, _ in layers:
        box = _frame_box(f)
        if box and not any(_shared(box, h) > _SAME_FRAME for h, _ in hosts):
            hosts.append((box, f))
    pinned = {_words(m["text"]) for f, _ in layers for m in f.get("page_notes", ())}
    titles: dict[int, dict[str, dict[str, Any]]] = {}
    moved: list[tuple[dict[str, Any], str]] = []
    for f, captions in layers:
        own = _frame_box(f)
        placed = {_words(m["text"]) for m in f.get("annotation_marks", ())}
        for c in captions:
            words = _words(c["text"])
            over = [i for i, (h, _) in enumerate(hosts) if _stands_over(c["box"], h)]
            mine = [i for i in over if own and _shared(own, hosts[i][0]) > _SAME_FRAME]
            if own is None or words in pinned or (mine and words in placed):
                continue
            if not mine:
                over = [i for i in over if _fits_another(c["box"], own, hosts[i][0])]
                if len(over) != 1:
                    continue
                if words in placed:
                    moved.append((f, words))
            titles.setdefault((mine or over)[0], {})[words] = c
    for i, found in titles.items():
        host = hosts[i][1]
        if len(found) != 1 or host.get("plot_title"):
            continue
        words, c = next(iter(found.items()))
        host["plot_title"] = c["text"]
        if c.get("font"):
            host["text_pt"] = {**host.get("text_pt", {}), "plot_title": c["font"]}
        for f, gone in moved:
            if gone == words:  # drawn as the title now
                marks = [m for m in f["annotation_marks"] if _words(m["text"]) != words]
                f["annotation_marks"] = marks
