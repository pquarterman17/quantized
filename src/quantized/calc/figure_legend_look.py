"""The legend's own look on export (``overrides["text_fonts"]["legend"]``).

The canvas draws the legend box with ``PlotView.legendLook`` (frame, background, text family and
colour, columns, swatch length, row gap, and the user's row list). The request carries it beside
the legend's font, in the same ``text_fonts.legend`` map (``lib/legendLookWire.ts``)::

    {"family": "Georgia", "color": "#223344", "frame_color": "#cc0000", "frame_width": 1.5,
     "bg": "#ffffee", "bg_alpha": 0.8, "columns": 2, "swatch_len": 3, "row_gap": 1,
     "rows": [1, 0], "hide": [2]}

Lengths are in the units the legend's text sets: ``swatch_len`` and ``row_gap`` in EMS of the
legend's own font size (matplotlib's ``handlelength`` and ``labelspacing`` are ems as well), so a
screen and an export draw the same proportion whatever the two default sizes are; ``frame_width`` is
in points (canvas px x 0.75). ``rows`` lists the display slots (index in the request's series list)
in the order the legend shows them (a slot that is not in it has no legend row, and the series
stays plotted); ``hide`` lists slots whose row is left out of whatever order the legend has.
``one_row`` puts every row in one line. ``by_row`` reads the columns row by row, as an imported
Origin legend does (``calc.figure_legend_above``).

Two kinds of keys. The ones matplotlib takes only when it builds the legend (columns, swatch,
row gap, the row list) are read by :func:`quantized.calc.figure_legend_order.draw_legend`, which
every renderer that draws the plot's legend goes through. The rest (family, colour, frame,
background) is styled on the drawn legend by :func:`style_look`, called from
``calc.figure_text_fonts.style_legend`` for every layout that styles a legend (facet grids, the
x-break figure, a page panel, the statistics figures). A layout that builds its own legend takes
the second kind only. With no key set nothing here runs and the legend is the one the preset draws.
Pure layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_fonts import resolve_font
from quantized.calc.figure_legend_above import COMPACT
from quantized.calc.figure_warnings import note_figure_warning
from quantized.calc.rich_spans import RICH_MAX
from quantized.heavy_import import heavy_imports

_MAX_RICH_ROWS = 500


def validate_rich(rich: Any) -> None:
    """Raise ``ValueError`` on a malformed ``rich`` map (a source that is no text, a bad key)."""
    if rich is None:
        return
    if not isinstance(rich, Mapping) or len(rich) > _MAX_RICH_ROWS:
        raise ValueError("legend row_rich must be a map of series positions to span sources")
    for key, src in rich.items():
        if not (isinstance(key, str) and key.isascii() and key.isdigit() and len(key) <= 4):
            raise ValueError("legend row_rich keys must be series positions")
        if not (isinstance(src, str) and len(src) <= RICH_MAX):
            raise ValueError("legend row_rich values must be span sources")


__all__ = [
    "column_sizes",
    "legend_look",
    "look_kwargs",
    "select_rows",
    "style_look",
    "validate_legend_look",
]

_HEX = re.compile(r"#[0-9a-fA-F]{6}")
_MAX_FAMILY = 120
_MAX_ROWS = 500
_DEFAULT_FRAME_PT = 0.75  # one CSS px: the canvas' own legend border
_SERIF = frozenset(
    {
        "times new roman",
        "times",
        "georgia",
        "garamond",
        "cambria",
        "palatino linotype",
        "palatino",
        "book antiqua",
        "baskerville",
        "constantia",
        "dejavu serif",
        "serif",
        "liberation serif",
    }
)
_MONO = frozenset(
    {
        "courier new",
        "courier",
        "consolas",
        "menlo",
        "monaco",
        "lucida console",
        "dejavu sans mono",
        "monospace",
        "liberation mono",
        "jetbrains mono",
    }
)


def _num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def legend_look(ov: Mapping[str, Any] | None) -> Mapping[str, Any]:
    """The legend look of an override bag (``text_fonts.legend``), ``{}`` when it has none."""
    fonts = (ov or {}).get("text_fonts")
    entry = fonts.get("legend") if isinstance(fonts, Mapping) else None
    return entry if isinstance(entry, Mapping) else {}


def validate_legend_look(entry: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a malformed look key; keys this module does not read are ignored."""
    fam = entry.get("family")
    if fam is not None and (not isinstance(fam, str) or not fam.strip() or len(fam) > _MAX_FAMILY):
        raise ValueError("legend family must be a font name")
    for key in ("color", "frame_color", "bg"):
        v = entry.get(key)
        if key == "bg" and v == "axes":  # the plot's own background, see :func:`style_look`
            continue
        if v is not None and not (isinstance(v, str) and _HEX.fullmatch(v)):
            raise ValueError(f"legend {key} must be a #rrggbb colour")
    for key, lo, hi in (
        ("frame_width", 0.0, 20.0),
        ("bg_alpha", 0.0, 1.0),
        ("swatch_len", 0.5, 10.0),
        ("row_gap", 0.0, 3.0),
    ):
        v = entry.get(key)
        if v is not None and not (_num(v) and lo <= v <= hi):
            raise ValueError(f"legend {key} must be a number from {lo:g} to {hi:g}")
    cols = entry.get("columns")
    if cols is not None and not (
        isinstance(cols, int) and not isinstance(cols, bool) and 1 <= cols <= 6
    ):
        raise ValueError("legend columns must be a whole number from 1 to 6")
    if entry.get("bg_auto") is not None and not isinstance(entry["bg_auto"], bool):
        raise ValueError("legend bg_auto must be true or false")
    for key in ("one_row", "by_row"):
        if entry.get(key) is not None and not isinstance(entry[key], bool):
            raise ValueError(f"legend {key} must be true or false")
    validate_rich(entry.get("row_rich"))
    for key in ("rows", "hide"):
        rows = entry.get(key)
        if rows is not None and not (
            isinstance(rows, Sequence)
            and not isinstance(rows, str)
            and len(rows) <= _MAX_ROWS
            and all(isinstance(r, int) and not isinstance(r, bool) and r >= 0 for r in rows)
        ):
            raise ValueError(f"legend {key} must be a list of series positions")


def column_sizes(n: int, columns: int) -> list[int]:
    """How many rows each column of a legend of ``n`` rows holds, as matplotlib splits them (the
    first columns take the extra rows). Also the canvas' split (``lib/legendColumns.ts``)."""
    cols = max(1, min(columns, n)) if n else 1
    rows, big = divmod(n, cols)
    return [rows + 1] * big + [rows] * (cols - big)


def select_rows(
    handles: Sequence[Any], slots: Sequence[int | None], rows: Sequence[int]
) -> list[int]:
    """The positions of ``handles`` the legend lists, in the order it lists them: the handles whose
    slot is in ``rows``, in ``rows`` order, then the handles that have no slot (they are not the
    user's to place), in their own order."""
    out: list[int] = []
    for slot in rows:
        out.extend(k for k, s in enumerate(slots) if s == slot and k not in out)
    out.extend(k for k, s in enumerate(slots) if s is None and k not in out)
    return out


def look_kwargs(look: Mapping[str, Any], n_rows: int) -> dict[str, Any]:
    """The ``ax.legend`` keywords of the keys matplotlib takes only at construction."""
    kw: dict[str, Any] = {}
    if look.get("one_row"):
        kw["ncols"] = max(1, n_rows)
    elif look.get("columns"):
        kw["ncols"] = int(look["columns"])
    if look.get("by_row"):  # an imported legend's row, as tight as Origin sets it
        kw.update(COMPACT)
    if look.get("swatch_len") is not None:
        kw["handlelength"] = float(look["swatch_len"])
    if look.get("row_gap") is not None:
        kw["labelspacing"] = float(look["row_gap"])
    return kw


def _family(name: str) -> str:
    key = name.strip().casefold()
    generic = "serif" if key in _SERIF else "sans-serif"
    res = resolve_font(name, generic)
    family = (
        "DejaVu Sans Mono" if res.status == "fallback" and key in _MONO else res.family
    )  # a fixed-width name falls back to fixed-width
    if res.status != "installed":
        note_figure_warning(f"Legend font {name} is not installed; the legend uses {family}.")
    return family


def style_look(legend: Any, look: Mapping[str, Any]) -> None:
    """Style one drawn legend with the look's text family and colour and its frame and background.
    A key the look does not set leaves that property as the preset drew it."""
    texts = [*legend.get_texts(), legend.get_title()]
    family = look.get("family")
    if isinstance(family, str) and family.strip():
        name = _family(family)
        for text in texts:
            text.set_fontfamily(name)
    if look.get("color"):
        for text in texts:
            text.set_color(look["color"])
    if look.get("row_rich"):
        with heavy_imports("quantized.calc.figure_legend_rich"):
            from quantized.calc.figure_legend_rich import attach_legend_runs
        attach_legend_runs(legend, look)  # after the colour: the runs take the text's ink
    width, edge, bg = look.get("frame_width"), look.get("frame_color"), look.get("bg")
    if width is None and edge is None and bg is None:
        return
    frame = legend.get_frame()
    drawn = legend.get_frame_on()
    if width is not None and float(width) == 0.0:
        line: float | None = 0.0
    elif width is not None or edge is not None:
        line = float(width) if width is not None else _DEFAULT_FRAME_PT
    else:
        line = None
    if (line is not None and line > 0) or bg is not None:
        legend.set_frame_on(True)
    if line is not None:
        frame.set_linewidth(line)
        if line == 0.0:
            frame.set_edgecolor("none")
    elif bg is not None and not drawn:
        frame.set_edgecolor("none")  # a background alone: the preset's own frame stays off
    if edge is not None and (line is None or line > 0):
        frame.set_edgecolor(edge)
    if bg is not None:
        # the export fit leaves a face of the user's or an import's alone; the app's own default
        # face (``bg_auto``: a panel legend's see-through face) stays the fit's to make readable
        legend._qz_own_face = not look.get("bg_auto")
        legend._qz_app_face = bool(look.get("bg_auto"))
        with heavy_imports("matplotlib.colors"):
            from matplotlib.colors import to_rgba

        alpha = look.get("bg_alpha")
        frame.set_alpha(None)  # the patch's own alpha would also fade the border
        if bg == "axes":  # the plot's background colour, whatever the preset's face is
            bg = legend.axes.get_facecolor() if legend.axes is not None else "#ffffff"
        frame.set_facecolor(to_rgba(bg, 1.0 if alpha is None else float(alpha)))
