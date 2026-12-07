"""Floating-column (207) and vector (218) plots of a ``.opju`` layer, drawn as marks.

Neither kind is a series quantized can draw; both are rectangles / arrows at
DATA coordinates, so a resolved layer gets ``figure["data_marks"]`` -- a list
of ``{"kind": "rect" | "arrow", "x1", "y1", "x2", "y2", ...}`` the frontend
turns into plot shapes (``lib/originDataMarks``; screen and the matplotlib
export already draw shapes). The plots themselves leave ``curves``.
Everything not proven below stays left out (``plot_type_not_drawn``).

**Plot type** 207 / 218 is byte 76 of the curve record (``opju_plot_kinds``).
**Modifiers.** The token's modifier block (``opju_plot_kinds.token_modifiers``)
names extra columns by Origin C ``COLDESIG_*``: 39 on a floating column =
the width column, 13 / 14 on a vector = its X / Y end.

Floating column -- PROVEN on the two ``Degree of impact`` error-block pages
(Graph511, Graph512; saved previews, measured in pixels): exactly two 207
plots, a group head (record byte 6 ``& 0x30`` = ``0x20``, value 41) then a
member (``0x10``, value 17), both naming the same width column (39). One
rectangle per row, centred on the plots' X with the width column's value as
its FULL width, spanning the head's Y to the member's Y. Preview blocks of
Graph511 are 20 / 30 / 41 px wide for widths 0.4 / 0.6 / 0.8 on a 50.7 px
per unit axis, centred on X = 1 / 2 / 3; Graph512 (X, width, bottom and top
are four different columns) 25 / 25 / 40 px for 0.5 / 0.5 / 0.8 and
0.7..1.1 / 1.8..2.3 as 11 / 14 px tall. NOT proven, left out: three or more
floating plots (``Graph26``: bars between consecutive Y plots is a reading of
its preview only, its preview also has group gaps its X does not carry) and a
floating plot with no width column. The bar colour is not decoded (the
record's colour is the black outline; the preview fills green):
``data_marks_not_decoded``.

Vector -- PROVEN on the two XYXY vector plots of the corpus (``30流场`` Graph6,
``50流场`` Graph10): one 218 plot whose modifiers are exactly 13 and 14 on
columns of its own sheet; the arrow runs (X, Y) -> (X end, Y end). Every
arrow of Graph6 is horizontal (the end Y equals the start Y on all 227 rows)
from a station line to the profile the layer's other plot draws (end X vs end
Y), as the preview shows. The arrowhead's size is not decoded.

Floating column, default width (F-230) -- PROVEN on the ``floating`` specimens
(``col_2`` / ``col_3`` / ``col_4``; Origin's own pictures, 2 / 3 / 4 columns
on 12 rows): n plots in one group (head ``0x20`` then members ``0x10``) on one
sheet, with NO modifier block, give n - 1 bars. Bar k spans plot k - 1's Y to
plot k's Y, plots paint in order (a later bar covers an earlier one), and the
bar is 0.8 of the X spacing wide, centred on X (measured: 100 px bars on a
125 px spacing). ``col_3`` row 3 (B 4.74, C 1.004, D 4.862) is all one colour
from 1.0 to 4.86, the last bar covering the first; ``col_4`` row 1 (B 2.352,
C 4.916, D 4.418, E 4.327) shows 2.352..4.327 / 4.327..4.418 / 4.418..4.916.
The covered parts are not emitted (a translucent rect would darken the
overlap). Read only on a uniform, ascending X (the 0.8 is measured on one);
any modifier block (Graph26 has 32) keeps the plot out. The bars' fill is a
palette ``FillColorList`` that no record byte carries (``fill_red`` changes
the saved list only), so it is not decoded. A FloatBar page (``floatbar_3``) is
the same plots in an exchanged-axes layer and stays out: shapes are not turned.

Vector arrowhead (F-231), PROVEN on the ``vector`` specimens: record byte 102 =
head length (45 -> 90 in ``head_len_long``, 65 on ``xyxy``), byte 104 = head
angle (30 -> 60 in ``head_angle_wide``), byte 105 bit 0 = open head (62 -> 63 in
``head_open``; the XYXY plots read 62 / 254, closed). Origin's own units; the
shape's head is not scaled by them, they ride on each arrow as ``head``.
XYAM (208) stays out (F-232): its arrow is a length in points, auto-scaled.

Both need a one-page layer (shapes are the page's, not a panel's) and are
capped at ``MAX_MARKS`` rows.
"""

from __future__ import annotations

from collections.abc import MutableMapping, Sequence
from typing import Any

import numpy as np

from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF
from quantized.io.origin_project.opju_plot_kinds import _sheet_column

__all__ = [
    "DATA_MARKS",
    "DATA_MARKS_NOT_DECODED",
    "FLOAT_PLOT",
    "SCRATCH_KEYS",
    "VECTOR_PLOT",
    "apply_mark_modifiers",
    "resolve_marks",
    "vector_head",
]

FLOAT_PLOT = 207
VECTOR_PLOT = 218
WIDTH_DESIG = 39  # COLDESIG: the floating column's width
X_END_DESIG = 13
Y_END_DESIG = 14
MAX_MARKS = 2000
DATA_MARKS = "data_marks"
DATA_MARKS_NOT_DECODED = "data_marks_not_decoded"
# curve keys read here, then dropped
SCRATCH_KEYS = ("floatWidth", "floatMods", "vectorX2", "vectorY2", "vectorHead")


def apply_mark_modifiers(
    curve: MutableMapping[str, Any],
    mods: list[tuple[int, str]] | None,
    record: bytes | None,
) -> None:
    """Note the width column of a 207 plot (``curve["floatWidth"]``) or the end
    columns of a 218 plot (``vectorX2`` / ``vectorY2``) when the modifier block
    has exactly the proven shape and names columns of the curve's own sheet."""
    if not mods or record is None or len(record) <= PLOT_TYPE_OFF:
        return
    book = str(curve.get("book", ""))
    codes = [c for c, _ in mods]
    kind = record[PLOT_TYPE_OFF]
    if kind == FLOAT_PLOT:
        curve["floatMods"] = True  # a modifier block: not the default-width shape
    if kind == FLOAT_PLOT and codes == [WIDTH_DESIG]:
        if col := _sheet_column(mods[0][1], book):
            curve["floatWidth"] = col
    elif kind == VECTOR_PLOT and sorted(codes) == [X_END_DESIG, Y_END_DESIG]:
        by = dict(mods)
        cx, cy = _sheet_column(by[X_END_DESIG], book), _sheet_column(by[Y_END_DESIG], book)
        if cx and cy:
            curve["vectorX2"], curve["vectorY2"] = cx, cy
            if head := vector_head(record):
                curve["vectorHead"] = head


HEAD_LENGTH_OFF, HEAD_ANGLE_OFF, HEAD_FLAGS_OFF = 102, 104, 105


def vector_head(record: bytes | None) -> dict[str, float | bool] | None:
    """The arrowhead of a 218 record (module docstring): Origin's length and
    angle units and whether it is open; ``None`` for a short record."""
    if record is None or len(record) <= HEAD_FLAGS_OFF:
        return None
    return {
        "length": float(record[HEAD_LENGTH_OFF]),
        "angle": float(record[HEAD_ANGLE_OFF]),
        "open": bool(record[HEAD_FLAGS_OFF] & 1),
    }


DEFAULT_WIDTH = 0.8  # of the X spacing (F-230)


def _uncovered(lo: float, hi: float, later: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """``[lo, hi]`` minus the union of ``later`` intervals, as pieces."""
    pieces = [(lo, hi)]
    for a, b in later:
        cut: list[tuple[float, float]] = []
        for p, q in pieces:
            if b <= p or a >= q:
                cut.append((p, q))
                continue
            if a > p:
                cut.append((p, a))
            if b < q:
                cut.append((b, q))
        pieces = cut
    return [(p, q) for p, q in pieces if q > p]


def _floating_default(
    curves: list[dict[str, Any]], books: Sequence[Any]
) -> list[dict[str, Any]] | None:
    """The visible bars of the default-width shape (F-230), else ``None``."""
    head, members = curves[0], curves[1:]
    if head.get("plotGroup") != "head" or any(m.get("plotGroup") != "member" for m in members):
        return None
    if any(c.get("floatMods") or c.get("floatWidth") for c in curves):
        return None
    book, x = str(head.get("book")), str(head.get("x"))
    if any((str(c.get("book")), str(c.get("x"))) != (book, x) for c in members):
        return None
    cols = _columns(books, book, [x, *(str(c.get("y")) for c in curves)])
    if cols is None or cols[0].size < 2:
        return None
    xs, ys = cols[0], cols[1:]
    step = np.diff(xs)
    if not (np.all(np.isfinite(step)) and step[0] > 0 and np.allclose(step, step[0], rtol=1e-6)):
        return None
    half = DEFAULT_WIDTH * float(step[0]) / 2
    marks: list[dict[str, Any]] = []
    for i in range(xs.size):
        vals = [float(y[i]) for y in ys]
        if not all(np.isfinite(v) for v in vals):
            continue
        spans = [(min(a, b), max(a, b)) for a, b in zip(vals, vals[1:], strict=False)]
        for k, (lo, hi) in enumerate(spans):
            for p, q in _uncovered(lo, hi, spans[k + 1 :]):
                marks.append(
                    {
                        "kind": "rect",
                        "x1": float(xs[i]) - half,
                        "y1": p,
                        "x2": float(xs[i]) + half,
                        "y2": q,
                    }
                )
    return marks


def _column(books: Sequence[Any], book: str, col: str) -> np.ndarray | None:
    """Column ``col`` of ``book`` as floats: its X column or a named value
    column. ``None`` for anything else (never a row-index stand-in)."""
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        names = [str(n) for n in meta.get("origin_column_names") or []]
        if col == str(meta.get("x_column_name") or ""):
            return np.asarray(bk.time, dtype=float)
        if col in names:
            return np.asarray(np.asarray(bk.values, dtype=float)[:, names.index(col)], dtype=float)
        return None
    return None


def _columns(books: Sequence[Any], book: str, cols: Sequence[str]) -> list[np.ndarray] | None:
    out = [_column(books, book, c) for c in cols]
    if any(c is None for c in out):
        return None
    arrays: list[np.ndarray] = [c for c in out if c is not None]
    return arrays if len({a.size for a in arrays}) == 1 else None


def _floating(curves: list[dict[str, Any]], books: Sequence[Any]) -> list[dict[str, Any]] | None:
    """The rectangles of the proven head + member pair, else ``None``."""
    head, member = curves
    book, x, width = str(head.get("book")), str(head.get("x")), head.get("floatWidth")
    if not (head.get("plotGroup") == "head" and member.get("plotGroup") == "member"):
        return None
    if not width or width != member.get("floatWidth"):
        return None
    if (str(member.get("book")), str(member.get("x"))) != (book, x):
        return None
    cols = _columns(books, book, [x, str(head.get("y")), str(member.get("y")), str(width)])
    if cols is None:
        return None
    xs, lo, hi, w = cols
    ok = np.isfinite(xs) & np.isfinite(lo) & np.isfinite(hi) & np.isfinite(w) & (w > 0)
    return [
        {
            "kind": "rect",
            "x1": float(xs[i] - w[i] / 2),
            "y1": float(min(lo[i], hi[i])),
            "x2": float(xs[i] + w[i] / 2),
            "y2": float(max(lo[i], hi[i])),
        }
        for i in np.flatnonzero(ok)
    ]


def _vector(curve: dict[str, Any], books: Sequence[Any]) -> list[dict[str, Any]] | None:
    """The arrows of the proven XYXY plot, else ``None``."""
    ends = (curve.get("vectorX2"), curve.get("vectorY2"))
    if not all(ends):
        return None
    book = str(curve.get("book"))
    cols = _columns(books, book, [str(curve.get("x")), str(curve.get("y")), *map(str, ends)])
    if cols is None:
        return None
    ok = np.logical_and.reduce([np.isfinite(c) for c in cols])
    extra: dict[str, Any] = {}
    if isinstance(curve.get("color"), str):
        extra["stroke"] = curve["color"]
    if isinstance(curve.get("lineWidth"), (int, float)):
        extra["width"] = max(0.5, float(curve["lineWidth"]))
    x, y, x2, y2 = cols
    if isinstance(curve.get("vectorHead"), dict):
        extra["head"] = curve["vectorHead"]
    return [
        {
            "kind": "arrow",
            "x1": float(x[i]),
            "y1": float(y[i]),
            "x2": float(x2[i]),
            "y2": float(y2[i]),
            **extra,
        }
        for i in np.flatnonzero(ok)
    ]


def _as_vector_curve(curve: dict[str, Any]) -> None:
    """Re-type the proven 218 plot as a vector curve: ``curve["vector"]`` names its end columns (of
    its own sheet) and the head's ``open`` flag (the length and angle units are not proven)."""
    head = curve.get("vectorHead")
    curve["vector"] = {
        "x2": str(curve["vectorX2"]),
        "y2": str(curve["vectorY2"]),
        **({"open": True} if isinstance(head, dict) and head.get("open") else {}),
    }
    curve.pop("plotType", None)


def resolve_marks(
    curves: list[dict[str, Any]], layers: int, books: Sequence[Any]
) -> tuple[list[dict[str, Any]], list[int], list[int]]:
    """``(marks, drawn, left_out)`` for the layer's provisional ``"floating"``
    and ``"vector"`` curves: the marks, the positions they replace, and the
    positions of plots to leave out (a kind that did not prove, module
    docstring)."""
    marks: list[dict[str, Any]] = []
    drawn: list[int] = []
    gone: list[int] = []
    for kind, size in (("floating", 2), ("vector", 1)):
        pos = [i for i, c in enumerate(curves) if c.get("plotType") == kind]
        if not pos:
            continue
        got = None
        if (
            layers == 1
            and len(pos) == size
            and not (kind == "floating" and not curves[pos[0]].get("floatWidth"))
        ):
            plots = [curves[i] for i in pos]
            got = _floating(plots, books) if kind == "floating" else _vector(plots[0], books)
            if kind == "vector" and got:
                # Item 55: the four columns are known, so the plot is a vector CURVE (XYXY) the app
                # draws, edits and exports as arrows; it stays in ``curves``, no marks are made.
                _as_vector_curve(curves[pos[0]])
                continue
        elif layers == 1 and kind == "floating" and len(pos) >= 2:
            got = _floating_default([curves[i] for i in pos], books)
        if got:
            marks += got
            drawn += pos
        else:
            gone += pos
    if len(marks) > MAX_MARKS:
        return [], [], sorted(drawn + gone)
    return marks, sorted(drawn), sorted(gone)
