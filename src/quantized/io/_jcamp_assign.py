"""JCAMP-DX ``##PEAK ASSIGNMENTS= (XYA)/(XYMA)`` tuples (for ``io/jcamp``).

Each peak is a parenthesized tuple ``(x[, y][, m][, <assignment>])``:
x = position, y = intensity (1.0 when omitted), m = multiplicity (ignored),
``<...>`` = the assignment text. The text may hold parentheses, commas or a
``>`` (``<n -> pi*>``), and some writers leave the brackets off.

Pure layer.
"""

from __future__ import annotations

import numpy as np

__all__ = ["decode_assignments"]


def _tuples(text: str) -> tuple[list[str], int]:
    """The bodies of the top-level ``(...)`` groups, and how many runs of text
    belonged to none (a cut-off or stray entry)."""
    bodies: list[str] = []
    stray = 0
    k, n = 0, len(text)
    while k < n:
        if text[k] != "(":
            end = text.find("(", k)
            end = n if end < 0 else end
            stray += bool(text[k:end].strip(" \t,;"))
            k = end
            continue
        depth, angle, j = 1, False, k + 1
        while j < n and depth:
            ch = text[j]
            if angle:
                # closes only where a tuple could go on: before ")" or ","
                angle = not (ch == ">" and text[j + 1 :].lstrip()[:1] in (")", ","))
            elif ch == "<":
                angle = True
            elif ch in "()":
                depth += 1 if ch == "(" else -1
            j += 1
        if depth:
            stray += 1
            break
        bodies.append(text[k + 1 : j - 1])
        k = j
    return bodies, stray


def decode_assignments(
    data_lines: list[str], xfactor: float, yfactor: float, form: str
) -> tuple[np.ndarray, np.ndarray, list[str], int]:
    """``(x, y, assignment per peak, entries that could not be read)``."""
    columns = 3 if "M" in form else 2  # numeric / multiplicity fields before the text
    xs: list[float] = []
    ys: list[float] = []
    assignments: list[str] = []
    bodies, skipped = _tuples(" ".join(data_lines))
    for body in bodies:
        head, bracket, tail = body.partition("<")
        fields = head.split(",")
        nums: list[float] = []
        for text in fields[:columns]:
            try:
                nums.append(float(text))
            except ValueError:
                break
        if not nums:
            skipped += 1
            continue
        if bracket:
            label = tail.rpartition(">")[0]
        else:
            label = ",".join(fields[columns:])
        xs.append(nums[0] * xfactor)
        ys.append((nums[1] if len(nums) > 1 else 1.0) * yfactor)
        assignments.append(label.strip())
    return np.asarray(xs, dtype=float), np.asarray(ys, dtype=float), assignments, skipped
