"""A page's free text shrinks with the page's band scale, as its axis titles do.

The band rule (``figure_page_bands``, the screen's ``lib/panelBandScale.ts``) shrinks the tick
numbers, axis titles and legend of a small multi-panel page by one scale ``s``. A free note is text
of the same page: left at full size while the frames and their gaps shrink, it runs over the
panel's own edge and over a neighbour. One rule: a note's own size, or the plot's base size when it
has none, is multiplied by ``s`` (never under the band floor, so the text stays readable). A note
at Origin's own size (``origin_pt``, drawn at its points times the page scale) follows the page
already and is left, as is a note sized by its Origin look.

The page's letters take the same scale (``figure_page_labels``). The screen's twin is
``lib/panelTextScale.ts``; ``tests/fixtures/wire/page_text_scale.json`` pins both.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["scaled_note_size", "scaled_notes"]


def scaled_note_size(size: float | None, base: float, s: float) -> float | None:
    """A note's size at band scale ``s`` (``size`` its own, ``None`` = the plot's ``base``);
    ``None`` when nothing changes (``s`` of 1 or more)."""
    if not s < 1.0:
        return None
    own = (
        size if isinstance(size, (int, float)) and not isinstance(size, bool) and size > 0 else base
    )
    return float(own) * s


def scaled_notes(notes: Any, base: float, s: float) -> Any:
    """``notes`` (the ``annotations`` override) with every size scaled by ``s``; the input
    unchanged when ``s`` is 1 or the value is not a list of notes."""
    if not s < 1.0 or not isinstance(notes, Sequence) or isinstance(notes, (str, bytes)):
        return notes
    out: list[Any] = []
    for note in notes:
        look = note.get("look") if isinstance(note, Mapping) else None
        sized_by_look = isinstance(look, Mapping) and isinstance(look.get("pt"), (int, float))
        if isinstance(note, Mapping) and (
            note.get("origin_pt") or (not note.get("size") and sized_by_look)
        ):
            out.append(dict(note))  # Origin's own size times the page scale: it follows the page
        elif isinstance(note, Mapping):
            size = scaled_note_size(note.get("size"), base, s)
            out.append({**note, "size": size} if size is not None else dict(note))
        else:
            out.append(note)
    return out
