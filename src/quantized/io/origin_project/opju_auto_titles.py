"""An Origin layer's AUTOMATIC axis titles, resolved from the layer's first curve (F-500).

**The gap.** Origin draws a title object whose text is the code ``%(?X)`` / ``%(?Y)``
(``X`` bottom, ``Y`` left or right) as the NAME of the layer's first plot's column: the
Long Name (the Short Name when it has none) followed by its Units in parentheses; the
options ``@LL`` (Long Name), ``@LU`` (Units), ``@LC`` (Comments) and ``@C`` (Short Name)
pick one part. The import left such an axis without a title, so the plot drew a list of
every plotted column ("G9: Maximum Stress (MPa), G9: Maximum Stress (2), ..."), where
Origin shows "Maximum Stress (MPa)" (acceptance 30b W6, 390 left and 491 bottom titles of the
corpus).

**What is resolved.** A title that, once its markup (``\\b(...)``, ``\\f:Font(...)``) is
removed, is exactly one code with one of those options. The bare form (no option) also
sets ``<axis>_title_auto``: the title is the plot's own, so the apply can keep it
following the plot instead of freezing it. Any other placeholder, a code beside literal
text, or an option not listed stays as it was (the apply's own resolver may still read
it; ``frontend/src/lib/originAxisTitles.ts``).

**Which plot.** The first curve of the figure whose book was imported (a curve plotted
against the row number names its X axis "Row Numbers"): the figure holds
only the plots Origin shows, in Origin's order. A curve that binds no X letter takes the
book's X column. A column the import did not produce resolves to nothing: the title stays
empty, never a guess. The same rule and cases, on the screen side, are
``tests/fixtures/wire/auto_axis_title.json`` (``originAxisTitles.test.ts``).

Pure library: figures and books in, figures out.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.io.origin_project.opju_book_long import book_long_name

__all__ = ["apply_auto_titles", "auto_code", "column_text", "resolve_code"]

_AXES = ("x", "y", "y2")
_CODE = re.compile(r"^\s*%\(\?([XY])\s*(?:,\s*@([A-Za-z]+)\s*)?\)\s*$")
_DEDUPED = re.compile(r"^(.*) \((\d+)\)$")


def auto_code(title: str) -> tuple[str, str] | None:
    """``(axis letter, option)`` when ``title`` is exactly one auto code, else ``None``."""
    m = _CODE.match(title or "")
    return None if m is None else (m.group(1), (m.group(2) or "").upper())


def _undeduped(book: Any, idx: int) -> str:
    """The Long Name of value column ``idx`` before ``DataStruct`` added " (2)"."""
    meta = book.metadata or {}
    raw = meta.get("origin_column_labels")
    if isinstance(raw, Sequence) and not isinstance(raw, str) and idx < len(raw):
        return str(raw[idx])
    labels = list(book.labels)
    m = _DEDUPED.match(labels[idx])
    return m.group(1) if m and m.group(1) in labels[:idx] else str(labels[idx])


def column_text(book: Any, letter: str) -> dict[str, str] | None:
    """``{short, long, unit, comment}`` of column ``letter`` of ``book`` (``""`` = the book's
    X column), ``None`` when the import holds no such column."""
    meta = book.metadata or {}
    comment = str((meta.get("column_comments") or {}).get(letter, ""))
    x_letter = str(meta.get("x_column_name") or "")
    if letter == "" or (x_letter and letter == x_letter):
        if not x_letter:
            return None  # a synthetic row index: no Origin column to name
        return {
            "short": x_letter,
            "long": str(meta.get("x_column_long") or ""),
            "unit": str(meta.get("x_column_unit") or ""),
            "comment": comment,
        }
    names = [str(n) for n in meta.get("origin_column_names") or []]
    if letter in names:
        idx = names.index(letter)
        long = _undeduped(book, idx)
        unit = str(book.units[idx]) if idx < len(book.units) else ""
        shown = "" if long == letter else long
        return {"short": letter, "long": shown, "unit": unit, "comment": comment}
    text = (meta.get("origin_text_column_labels") or {}).get(letter)
    if isinstance(text, Mapping):
        return {
            "short": letter,
            "long": str(text.get("long_name") or ""),
            "unit": str(text.get("unit") or ""),
            "comment": comment,
        }
    return None


def resolve_code(col: Mapping[str, str], option: str) -> str | None:
    """What option ``option`` of an auto code names in ``col``; ``None`` when nothing."""
    if option == "":
        name = col["long"] or col["short"]
        return f"{name} ({col['unit']})" if col["unit"] else name
    if option == "LL":
        return col["long"] or None
    if option == "LU":
        return col["unit"] or None
    if option == "LC":
        return col["comment"] or None
    if option == "C":
        return col["short"]
    return None  # an option not decoded: never guessed


def _first_curve(figure: Mapping[str, Any], books: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """The layer's first curve, or ``None`` when a curve was left out: the left-out one may be
    Origin's first plot (Figure 3 and 4 `Graph61`: only the fit is imported, and Origin's
    title is the data column's), so the title is not guessed from the next one."""
    if figure.get("curve_sheet_omitted") or int(figure.get("n_curves") or 0) > len(
        figure.get("curves") or []
    ):
        return None
    return next((c for c in figure.get("curves") or [] if str(c.get("book", "")) in books), None)


def _named_by(
    figure: Mapping[str, Any], books: Mapping[str, Any], axis: str, first: Mapping[str, Any]
) -> Mapping[str, Any]:
    """The curve an axis title is named after: each Y axis of a layer with curves attached to its
    second one takes the first curve ON that axis (opju_second_axis), else the first curve."""
    if axis == "x" or (axis == "y" and not figure.get("second_y")):
        return first
    on = [c for c in figure.get("curves") or [] if bool(c.get("secondY")) is (axis == "y2")]
    return next((c for c in on if str(c.get("book", "")) in books), first)


def apply_auto_titles(
    figs: list[dict[str, Any]], books: Sequence[Any], raw: bytes | None = None
) -> list[dict[str, Any]]:
    """``figs`` with each automatic axis title resolved (module docstring); a figure with none
    is returned as it was. ``raw`` (the project bytes) lets ``@WL`` name the workbook by its long
    name where ``opju_book_long`` reads it (F-1308)."""
    by_book = {str((b.metadata or {}).get("origin_book") or ""): b for b in books}
    out: list[dict[str, Any]] = []
    for fig in figs:
        patch: dict[str, Any] = {}
        first = None
        for axis in _AXES:
            code = auto_code(str(fig.get(f"{axis}_title") or ""))
            if code is None or (code[0] == "X") != (axis == "x"):
                continue
            first = first or _first_curve(fig, by_book)
            col = None
            if first is not None and axis == "x" and first.get("xRows") and not first.get("x"):
                # plotted against the row number: Origin names the axis "Row Numbers"
                patch["x_title"] = "Row Numbers" if code[1] == "" else ""
                if code[1] == "":
                    patch["x_title_auto"] = True
                continue
            if first is not None:
                named = _named_by(fig, by_book, axis, first)
                letter = str(named.get("x") or "") if axis == "x" else str(named.get("y") or "")
                col = column_text(by_book[str(named["book"])], letter)
            if code[1] == "WL" and first is not None and raw is not None:
                text = book_long_name(raw, str(first["book"]))
            else:
                text = resolve_code(col, code[1]) if col is not None else None
            patch[f"{axis}_title"] = text or ""
            if text and code[1] == "":
                patch[f"{axis}_title_auto"] = True
        out.append({**fig, **patch} if patch else fig)
    return out
