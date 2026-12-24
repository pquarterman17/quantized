"""Page labels of a multi-panel ``.opju`` page, each pinned to its nearest panel (F-366, F-367).

A note Origin attaches to the PAGE keeps its box's top-left as ``left / width`` and ``top / height``
of the page (F-358) and the object's anchor says that point is the corner (F-360). Such a note often
lies outside every layer's frame: the ``(a)``, ``(b)`` panel labels above and left of a panel. A
layer window cannot show it, so ``opju_text_frames`` hands it up as a candidate (``page_notes`` of
the layer's text) and this pass, which sees every frame of the page, decides where it goes.

**The rule.** The owner is the layer whose frame is nearest to the note's box (the distance between
the two rectangles in page units, 0 when they touch or overlap; a tie goes to the lower layer
number). The note then keeps its place relative to that frame: ``u`` and ``v`` are the box corner as
fractions of the owner's frame (0 at the left / top edge, 1 at the right / bottom edge), so a label
above and left of a panel is at a small negative ``u`` and ``v``. A renderer places it at
``frame.left + u * frame.width`` whatever the frame's size, which keeps the label beside its own
panel when the stage is stretched, letterboxed or exported at another size.

A layer parked wholly off the page (``off_page``, F-370) is no panel and owns no label; a label it
hosts itself is still on the page and goes to the nearest panel. A HIDDEN layer (F-1526) draws
nothing: it owns no label and a label it hosts is not drawn, but its frame still says that the page
has several panels, so a label of a shown layer keeps its place. **The limit:** only a page of
panels draws a pinned label. Where the layers left over open as ONE plot (one shown layer, or a
double-Y pair) the label is not drawn, and the apply says so in a notice (F-1548).

**Fail closed.** A page of one panel has no panels to pin to: its notes stay listed (the corpus has
no proven one-layer case). A note whose nearest frame is further than ``_REACH`` of the page away,
or whose owner frame is degenerate, stays listed. A candidate whose text a mark of its OWN
layer already carries is not repeated; another layer's mark says nothing about it (a page often
repeats one label on every panel).

Pure library: figure dicts in, figure dicts out.
"""

from __future__ import annotations

from collections.abc import Collection
from typing import Any

__all__ = ["assign_page_notes", "pin_to_panel"]

_REACH = 0.35  # of the page's longer side: a label further from every frame stays listed


def _gap(lo1: float, hi1: float, lo2: float, hi2: float) -> float:
    return max(lo1 - hi2, lo2 - hi1, 0.0)


def pin_to_panel(
    note: dict[str, Any], frames: list[dict[str, int]], page: dict[str, int]
) -> tuple[int, float, float] | None:
    """``(index into frames, u, v)`` of the page note ``note`` (module docstring), or ``None``."""
    x, y = note["x"] * page["width"], note["y"] * page["height"]
    best: tuple[float, int] | None = None
    for i, fr in enumerate(frames):
        if fr["right"] <= fr["left"] or fr["bottom"] <= fr["top"]:
            continue
        dx = _gap(x, x + note["w"], fr["left"], fr["right"])
        dy = _gap(y, y + note["h"], fr["top"], fr["bottom"])
        d = (dx * dx + dy * dy) ** 0.5
        if best is None or d < best[0] - 1e-9:
            best = (d, i)
    if best is None or best[0] > _REACH * max(page["width"], page["height"]):
        return None
    fr = frames[best[1]]
    return (
        best[1],
        (x - fr["left"]) / (fr["right"] - fr["left"]),
        (y - fr["top"]) / (fr["bottom"] - fr["top"]),
    )


def assign_page_notes(figures: list[dict[str, Any]], hidden: Collection[int] = ()) -> None:
    """Pop ``_page_cands`` from every figure and set ``page_notes`` on the owner panels.
    ``hidden``: the positions in ``figures`` of the layers Origin does not draw."""
    pages: dict[str, list[tuple[dict[str, Any], bool]]] = {}
    for i, f in enumerate(figures):
        pages.setdefault(f["name"], []).append((f, i not in hidden))
    for layers in pages.values():
        cands = [(f, c) for f, shown in layers if shown for c in f.get("_page_cands", ())]
        on_page = [(f, shown) for f, shown in layers if not f.get("off_page")]
        page = layers[0][0].get("page")
        if len(on_page) < 2 or not page or not all(f.get("frame") for f, _ in on_page):
            continue
        panels = [f for f, shown in on_page if shown]
        frames = [f["frame"] for f in panels]
        for host, c in cands:
            drawn = {m["text"] for m in host.get("annotation_marks", ())}
            pinned = pin_to_panel(c, frames, page)
            if pinned is None or c["text"] in drawn:
                continue
            i, u, v = pinned
            panels[i].setdefault("page_notes", []).append(
                {"text": c["text"], "u": round(u, 6), "v": round(v, 6)}
                | {k: c[k] for k in ("font", "color") if k in c}
            )
    for f in figures:
        f.pop("_page_cands", None)
