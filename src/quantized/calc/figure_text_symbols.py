"""Text symbols for the publication renderer (plan item 24, Origin's Plot
Details > Symbol > Unicode).

The export half of ``frontend/src/lib/uplotTextSymbols.ts``. A series with
``marker_text`` (1-3 characters) draws that string, centred, at each point in
the series colour instead of a glyph; ``marker_text_size`` is its font size in
points (4-72, default :data:`TEXT_SYMBOL_PT`). Rules shared with the canvas:

* the rows are the series' DRAWN points (finite x and y) in row order, every
  ``marker_every``-th one, at most :data:`TEXT_SYMBOL_MAX` of them -- a longer
  series keeps its first rows and the figure says so;
* the string replaces the glyph whether or not ``marker`` is on, and bars
  draw none;
* ``marker_texts`` (one string or null per row, resolved by the client from a column, the
  letters A, B, C... or the SOURCE row numbers) replaces ``marker_text``: each kept row draws
  its own text and a blank one draws none (thinning and the cap count the drawn rows, blank
  or not). A list whose length is not the series' row count is ignored (the literal text,
  else nothing);
* a bad value draws nothing (an export never fails on a style hint).
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_edge_symbols import note_number_reach
from quantized.calc.figure_warnings import note_figure_warning
from quantized.heavy_import import heavy_imports

__all__ = [
    "TEXT_SWATCH_ATTR",
    "TEXT_SYMBOL_MAX",
    "TEXT_SYMBOL_PT",
    "apply_point_texts",
    "apply_text_symbols",
    "row_texts",
    "text_swatch",
    "text_symbol",
    "warn_text_source_unresolved",
]

TEXT_SYMBOL_PT = 10.0
TEXT_SYMBOL_MAX = 5000
#: A line drawn with text symbols carries its legend swatch (first character, size).
TEXT_SWATCH_ATTR = "_qz_text_swatch"
TEXT_LOOK_ATTR = "_qz_text_look"


TEXT_ROW_MAX_CHARS = 32


def warn_text_source_unresolved(
    specs: Sequence[Mapping[str, Any] | None] | None, where: str
) -> bool:
    """Say, once, that a series asks for per-point text (``marker_text_from``: letters, row
    numbers, a named column) but carries no ``marker_texts``: the client could not read the
    rows behind ``where``'s points (a facet grid split by a group or an encoding, or one that
    greys excluded rows), so every point shows the plain text. Never a silent fallback."""
    if not any(
        isinstance(s, Mapping)
        and s.get("marker_text_from") is not None
        and not isinstance(s.get("marker_texts"), list)
        for s in specs or []
    ):
        return False
    note_figure_warning(
        f"Per-point text symbols are not drawn in {where}: the rows behind the points could not "
        "be read (a grid split by a group or an encoding, one that greys excluded rows, or "
        "panels that do not line up with the sheet), so those points show the plain symbol text."
    )
    return True


def row_texts(spec: Mapping[str, Any] | None, n: int) -> list[str | None] | None:
    """The per-row texts of ``spec`` for ``n`` rows, or None (absent, or the wrong length)."""
    raw = spec.get("marker_texts") if isinstance(spec, Mapping) else None
    if not isinstance(raw, list) or len(raw) != n:
        return None
    return [t[:TEXT_ROW_MAX_CHARS] if isinstance(t, str) and t.strip() else None for t in raw]


def text_symbol(spec: Mapping[str, Any] | None) -> tuple[str, float, int] | None:
    """``(text, size_pt, every)`` for a valid text symbol, else None. A per-row series
    (``marker_texts``) has text ``""``; :func:`row_texts` holds the rows' own."""
    if not isinstance(spec, Mapping) or spec.get("bars"):
        return None
    text = spec.get("marker_text")
    if isinstance(spec.get("marker_texts"), list):
        text = text if isinstance(text, str) else ""
    elif not isinstance(text, str) or not text.strip() or len(text) > 3:
        return None
    size = spec.get("marker_text_size")
    ok = isinstance(size, int | float) and not isinstance(size, bool) and 4 <= size <= 72
    every = spec.get("marker_every")
    good = isinstance(every, int) and not isinstance(every, bool) and 1 < every <= 100000
    return text, float(size) if ok else TEXT_SYMBOL_PT, int(every) if good else 1  # type: ignore[arg-type]


_FONTS = ("sans-serif", "serif", "monospace")


def text_look(spec: Mapping[str, Any] | None) -> dict[str, Any]:
    """The look of a text symbol (item 55): ``color`` (``#rrggbb``), ``fontweight`` and
    ``fontfamily`` from ``marker_text_color`` / ``marker_text_bold`` / ``marker_text_font``;
    invalid values are absent (``symbolSanitize.validTextColor``, ``validTextFont``)."""
    out: dict[str, Any] = {}
    if not isinstance(spec, Mapping):
        return out
    color = spec.get("marker_text_color")
    if isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        out["color"] = color
    if spec.get("marker_text_bold") is True:
        out["fontweight"] = "bold"
    font = spec.get("marker_text_font")
    if font in _FONTS:
        out["fontfamily"] = font
    return out


def _place_texts(
    ax: Any, xs: Any, ys: Any, idx: Any, spec: Mapping[str, Any] | None, colour: Any, zorder: float
) -> tuple[str, float] | None:
    """Draw ``spec``'s text at the drawn rows among ``idx`` (module doc), in ``colour``.
    Returns the (first character, size) of the legend swatch, or None when nothing is drawn."""
    sym = text_symbol(spec)
    if sym is None:
        return None
    text, size, every = sym
    drawn = [i for i in idx if i < len(ys) and np.isfinite(xs[i]) and np.isfinite(ys[i])]
    rows = drawn[::every]
    if len(rows) > TEXT_SYMBOL_MAX:
        note_figure_warning(
            f"Text symbols are drawn on the first {TEXT_SYMBOL_MAX} points of a series; "
            f"{len(rows) - TEXT_SYMBOL_MAX} more were left plain."
        )
        rows = rows[:TEXT_SYMBOL_MAX]
    per_row = row_texts(spec, len(ys))
    if per_row is None and isinstance(spec, Mapping) and isinstance(spec.get("marker_texts"), list):
        note_figure_warning(
            "Per-point text symbols do not fit this series' rows, so it keeps "
            f"{'its text' if text.strip() else 'plain glyphs'}."
        )
    if per_row is None and not text.strip():
        return None  # per-row texts that do not fit the rows, and no literal text: the glyphs stay
    look = text_look(spec)
    shown = [i for i in rows if (text.strip() if per_row is None else per_row[i])]
    chars = max((len(text) if per_row is None else len(per_row[i] or "") for i in shown), default=0)
    if shown:  # the tick numbers a text symbol covers are kept clear, as a glyph's are
        note_number_reach(ax, xs[shown], ys[shown], 0.5 * size * max(1.0, 0.6 * chars))
    pool = (text if per_row is None else "", *(per_row or []))
    first = next((t for t in pool if t and t.strip()), "")
    for i in rows:
        own = text if per_row is None else per_row[i]
        if not own:
            continue
        ax.text(
            xs[i],
            ys[i],
            own,
            ha="center",
            va="center",
            fontsize=size,
            **{"color": colour, **look},
            clip_on=False,
            zorder=zorder + 0.1,
            gid="text-symbol",
        )
    return (first.strip()[0], size) if first else ("", size)


def apply_text_symbols(line: Any, spec: Mapping[str, Any] | None) -> None:
    """Replace ``line``'s glyphs with ``spec``'s text (module doc). The line keeps its data, so the
    limits do not change; its marker is cleared and one ``Text`` per kept point is added."""
    ax = getattr(line, "axes", None)
    if ax is None or text_symbol(spec) is None:
        return
    xs = np.asarray(line.get_xdata(), dtype=float)
    ys = np.asarray(line.get_ydata(), dtype=float)
    base = line.get_markevery()
    idx = [int(i) for i in base] if isinstance(base, list | tuple | np.ndarray) else range(len(ys))
    swatch = _place_texts(ax, xs, ys, idx, spec, line.get_color(), line.get_zorder())
    if swatch is None:
        return
    line.set_marker("")
    if text_look(spec):
        setattr(line, TEXT_LOOK_ATTR, text_look(spec))  # the legend swatch is drawn in it too
    if swatch[0]:
        setattr(line, TEXT_SWATCH_ATTR, swatch)


def apply_point_texts(
    ax: Any, collection: Any, xs: Any, ys: Any, spec: Mapping[str, Any] | None, colour: Any
) -> bool:
    """Text symbols on a colour-mapped scatter (a ``PathCollection``, not a ``Line2D``): the
    series' ``xs``/``ys`` rows, the same rule as :func:`apply_text_symbols`. The string replaces
    the dots, so they are hidden (size 0) and the colour bar stays. True when text was drawn."""
    xv = np.asarray(xs, dtype=float)
    yv = np.asarray(ys, dtype=float)
    swatch = _place_texts(ax, xv, yv, range(len(yv)), spec, colour, collection.get_zorder())
    if swatch is None:
        return False
    collection.set_sizes([0.0])
    return True


def glyph_marker(ch: str, size: float, look: Mapping[str, Any]) -> tuple[Any, float]:
    """The legend marker of a text symbol: the character in the symbol's own font and weight (a
    ``TextPath``, upright, as the ``Text`` in the plot), centred on its extents, and the marker size
    that makes one em ``size`` points. ``(None, 0)`` when the font has no such glyph (an empty path)
    or the path cannot be built: the caller then keeps the plain math-text glyph."""
    with heavy_imports("matplotlib.font_manager", "matplotlib.path", "matplotlib.textpath"):
        from matplotlib.font_manager import FontProperties
        from matplotlib.path import Path
        from matplotlib.textpath import TextPath
    try:
        prop = FontProperties(
            family=look.get("fontfamily", "sans-serif"), weight=look.get("fontweight", "normal")
        )
        raw = TextPath((0, 0), ch, size=1.0, prop=prop)
    except (ValueError, RuntimeError):
        return None, 0.0
    verts = np.asarray(raw.vertices, dtype=float)
    if len(verts) < 3 or not np.all(np.isfinite(verts)):
        return None, 0.0
    centred = verts - (verts.min(axis=0) + verts.max(axis=0)) / 2
    reach = float(np.abs(centred).max())
    if reach <= 0:
        return None, 0.0
    return Path(centred, raw.codes), 2.0 * reach * size


def text_swatch(handle: Any) -> Any:
    """The legend handle for ``handle``: a text-symbol line gets a proxy line (same colour, dash and
    width) whose marker is its first character, as the canvas swatch shows; any other handle, or a
    character matplotlib cannot set as a marker, comes back unchanged."""
    mark = getattr(handle, TEXT_SWATCH_ATTR, None)
    if not mark:
        return handle
    ch, size = mark
    look = getattr(handle, TEXT_LOOK_ATTR, None) or {}
    with heavy_imports("matplotlib.lines", "matplotlib.markers"):
        from matplotlib.lines import Line2D
        from matplotlib.markers import MarkerStyle
    glyph, marker_size = glyph_marker(ch, size, look)
    if glyph is None:
        try:
            glyph = MarkerStyle(r"$\$$" if ch == "$" else f"${ch}$")
        except ValueError:
            return handle
        marker_size = size
    proxy = Line2D(
        [],
        [],
        color=look.get("color") or handle.get_color(),
        linestyle=handle.get_linestyle(),
        linewidth=handle.get_linewidth(),
        marker=glyph,
        markersize=marker_size,
        label=handle.get_label(),
    )
    for name, value in vars(handle).items():
        if name.startswith("_qz"):
            setattr(proxy, name, value)
    return proxy
