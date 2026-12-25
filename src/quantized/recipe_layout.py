"""How wide a recipe's input was, and an input laid out as wide.

A formula column lands after EVERY column of its sheet and later steps address
it by position, so a recipe that reads a column it added is right only on a file
as wide as the recording one. ``width_bounds`` / ``width_check`` mirror
``frontend/src/lib/recipeWidth.ts`` (the reasoning is there); both are held to
``frontend/src/lib/__fixtures__/recipeRules.json``. Pure.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping, Sequence
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct

__all__ = ["conform_width", "width_bounds", "width_check"]

#: lib/recipeExpect.ts KEEPS_COLUMNS: every input column stays in its place.
_KEEPS_COLUMNS = frozenset(("resample", "fillmissing", "standardize", "dedupe"))
#: lib/recipeWidth.ts UNLISTED: old recipes never listed their columns.
_UNLISTED = frozenset(("fillmissing", "standardize", "dedupe"))
_IN_PLACE = frozenset(("promote", "metaclean"))


def _derives(step: Mapping[str, Any]) -> bool:
    return step["kind"] == "transform" and step["params"].get("op") not in _IN_PLACE


def _keeps_columns(p: Mapping[str, Any]) -> bool:
    return p.get("op") in _KEEPS_COLUMNS or (
        p.get("op") == "sigop" and p.get("method") == "reduce-nth"
    )


def _column_steps(steps: Sequence[Mapping[str, Any]]) -> Iterator[Mapping[str, Any]]:
    """The (enabled) steps whose column positions are still the input's."""
    for step in steps:
        yield step
        p = step["params"]
        if _derives(step) and (p.get("inputIsTarget") is False or not _keeps_columns(p)):
            return


def _refs(step: Mapping[str, Any]) -> set[int]:
    """The column positions ``step`` names (``lib/recipeExpect.ts`` ``inputColumnRefs``)."""
    kind, p = step["kind"], step["params"]
    named: list[Any] = []
    if kind == "expression":
        for name in re.findall(r"(?<![\w.])[A-Z]+(?![\w(])", str(p.get("expr", ""))):
            n = 0
            for ch in name:
                n = n * 26 + ord(ch) - 64
            named.append(n - 1)
    elif kind == "fit":
        named = [p.get("yKey", 0), p.get("xKey")]
    elif kind == "correction":
        chosen = (p.get("params") or {}).get("signalChannels")
        named = chosen if isinstance(chosen, list) else []
    elif kind == "transform" and p.get("inputIsTarget") is not False:
        op = p.get("op")
        args = p.get("args") if isinstance(p.get("args"), Mapping) else {}
        assert isinstance(args, Mapping)
        lists = [p.get("keys") if op == "dedupe" else p.get("channels")]
        if op == "sigop":
            named = [args.get("magnitudeChannel"), args.get("phaseChannel")]
        if op in ("sigop", "stack", *_UNLISTED):
            named += [c for v in lists if isinstance(v, list) for c in v]
    return {c for c in named if isinstance(c, int) and not isinstance(c, bool) and c >= 0}


def _added(step: Mapping[str, Any]) -> list[str]:
    p = step["params"]
    if step["kind"] != "expression" and p.get("op") != "promote":
        return []
    sigma = p.get("sigmaName")
    return [str(p.get("name", "")), *([sigma] if isinstance(sigma, str) else [])]


def width_bounds(
    steps: Sequence[Mapping[str, Any]], expects: Any
) -> tuple[int, int | None, int] | None:
    """``(fewest, most or None, position)`` for the recording input's width, or
    ``None`` when it does not matter (or was recorded). ``steps``: enabled ones."""
    if not isinstance(expects, Mapping) or expects.get("fullWidth") is True:
        return None
    columns = expects.get("columns")
    if not isinstance(columns, list):
        return None
    added: set[str] = set()
    lo, hi, past = len(columns), None, None
    on_input = True
    for step in _column_steps(steps):
        listed = on_input and not (
            step["kind"] == "transform" and step["params"].get("op") in _UNLISTED
        )
        for c in _refs(step):
            lo = max(lo, c - len(added) + 1)
            if c < len(columns) or not added:
                continue
            past = c if past is None else min(past, c)
            if listed:
                hi = c if hi is None else min(hi, c)
        added.update(_added(step))
        on_input = on_input and not _derives(step)
    return None if past is None else (lo, hi, past)


def width_check(
    bounds: Sequence[int | None] | None, width: int, match: str = "name"
) -> tuple[str | None, list[str]]:
    """``(why an input of width columns cannot run or None, notes)``."""
    if bounds is None:
        return None, []
    lo, hi, past = bounds
    assert lo is not None and past is not None
    if width < lo or (hi is not None and width > hi):
        return (
            f"a step reads column {past + 1}, which was a column the recipe adds; with this "
            f"file's {width} column(s) it would read another one. Save the recipe again to run "
            "it on files of another width"
        ), []
    if lo == hi:
        return None, []
    if hi is None or match == "position":
        return None, [
            f"a step reads column {past + 1}, which may be a column the recipe adds: this recipe "
            "does not say how many columns its file had, so this file must have as many"
        ]
    return (
        f"a step reads column {past + 1}, which may be a column the recipe adds, and this recipe "
        "does not say how many columns its file had. Save the recipe again, or match columns by "
        "position if this file is laid out like the recording"
    ), []


def conform_width(
    expects: Any, data: DataStruct
) -> tuple[DataStruct, list[str]]:
    """``data`` laid out as wide as the recording input, for a recipe that adds
    columns (``expects.fullWidth``, ``lib/recipeExpect.ts``): the recorded
    steps find the added columns right after that width, so extra columns are
    left out and missing (never read) ones are blank -- the app's working copy
    (``lib/recipePreflight.ts`` ``conformData``). Unchanged otherwise."""
    if not isinstance(expects, Mapping) or expects.get("fullWidth") is not True:
        return data, []
    columns = expects.get("columns")
    if not isinstance(columns, list) or len(columns) == data.n_channels:
        return data, []
    width, have = len(columns), data.n_channels
    keep = min(width, have)
    values = np.full((data.values.shape[0], width), np.nan)
    values[:, :keep] = data.values[:, :keep]
    pad = [c if isinstance(c, Mapping) else {} for c in columns[keep:]]
    notes = (
        [f"columns after {width} are left out: the recipe adds its own there"]
        if have > width
        else []
    )
    out = DataStruct.create(
        data.time,
        values,
        labels=[*data.labels[:keep], *(str(c.get("name", "")) for c in pad)],
        units=[*data.units[:keep], *(str(c.get("unit", "")) for c in pad)],
        metadata=data.metadata,
        cat_levels={k: v for k, v in (data.cat_levels or {}).items() if k < keep} or None,
        level_order={k: v for k, v in (data.level_order or {}).items() if k < keep} or None,
    )
    return out, notes
