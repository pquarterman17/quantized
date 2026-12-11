"""The statistics box of an Origin normal Q-Q page (F-900 to F-903).

``plot_prob`` draws a box of five rows under the legend, Mean / SD / N / AD / P (the ``ParamTable``
graphic object, a table of the derived sheet ``Book@N``: its label column ``E`` and value column
``B`` hold ``Mean``, ``SD``, ``N``, ``AD`` and ``P`` in rows 3 to 7). The Stat Stage's Q-Q has the
same box as an option (``qq.stats``: ``mean``, ``sd``, ``n``, ``ad``, ``p``), so the page maps to
it only when everything the box shows is proven to be what the stage would print:

* **shown (F-901).** The layer holds ONE object named ``ParamTable``, an unpacked record of 161
  bytes (``opju_blocks.rle_expand``) with the name at byte 70, and byte 40 is ``0x01``. Hiding the
  box (``ParamTable.show = 0``) changes only that byte, to ``0x11``; five other one-property
  specimens (scatter colour, line colour, band colour, dash, legend text) leave it alone. Any
  other byte value, a second object or another length: not read (fail closed).
* **values (F-902).** The five rows of the sheet are the labels above, in that order, and each
  value equals what the stage computes from the source sample (mean, SD with ``n - 1``, ``n``,
  the Anderson-Darling ``A2`` and its p-value) to 1e-6 relative. Origin prints 2 decimals
  (``Mean 10.18``); the stage prints its own digits. A box whose value differs is not mapped:
  the stage would print a number Origin does not.

Pure library: bytes and arrays in, the list of rows out.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc.figure_qq_stats import AD_MIN_N, ad_p_value, anderson_darling_a2
from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = ["qq_stats_rows"]

_NAME = b"ParamTable"
_LENGTH = 161
_NAME_AT = 70
_SHOW_AT = 40
_SHOWN = 0x01
_LABELS = ("Mean", "SD", "N", "AD", "P")
_ROWS = ["mean", "sd", "n", "ad", "p"]
_RTOL = 1e-6


def _object_at(raw: bytes, p: int) -> bytes | None:
    """The unpacked run starting with ``80`` at ``p``, when it expands exactly."""
    if raw[p] != 0x80:
        return None
    q = p + 1
    clen = raw[q] & 0x7F
    if raw[q] & 0x80:
        clen |= raw[q + 1] << 7
        q += 2
    else:
        q += 1
    return rle_expand(raw, q, clen) if 8 <= clen <= 4000 else None


def box_is_shown(raw: bytes, span: tuple[int, int]) -> bool:
    """True when the page holds exactly one ``ParamTable`` record and it is shown (module doc)."""
    records: list[bytes] = []
    at = raw.find(_NAME, *span)
    while at >= 0:
        for p in range(max(span[0], at - 400), at):
            obj = _object_at(raw, p)
            if obj is not None and len(obj) == _LENGTH and obj[_NAME_AT:].startswith(_NAME):
                records.append(obj)
                break
        at = raw.find(_NAME, at + 1, span[1])
    return len(records) == 1 and records[0][_SHOW_AT] == _SHOWN


def _rows_of(meta: dict[str, Any], values: np.ndarray) -> dict[str, float] | None:
    """``{label: value}`` of the sheet's five statistics rows, in order, or None."""
    names = [str(n) for n in meta.get("origin_column_names") or []]
    for key, labels in (meta.get("origin_text_columns") or {}).items():
        if not isinstance(labels, list) or "Mean" not in labels:
            continue
        i = labels.index("Mean")
        # the values sit in the column right after the labels' (``E`` labels, ``F`` values)
        value_col = chr(ord(str(key)[-1]) + 1) if len(str(key)) == 1 else ""
        if labels[i : i + 5] != list(_LABELS) or value_col not in names:
            return None
        if values.ndim != 2 or values.shape[0] < i + 5:
            return None
        col = values[i : i + 5, names.index(value_col)]
        return dict(zip(_LABELS, (float(v) for v in col), strict=True))
    return None


def qq_stats_rows(
    raw: bytes | None,
    span: tuple[int, int] | None,
    meta: dict[str, Any],
    values: np.ndarray,
    sample: np.ndarray,
) -> list[str]:
    """``["mean", "sd", "n", "ad", "p"]`` when the box is shown and reproduced, else ``[]``."""
    n = int(sample.size)
    if raw is None or span is None or n < AD_MIN_N or not box_is_shown(raw, span):
        return []
    got = _rows_of(meta, values)
    if got is None:
        return []
    a2 = anderson_darling_a2(sample.tolist())
    want = {
        "Mean": float(np.mean(sample)),
        "SD": float(np.std(sample, ddof=1)),
        "N": float(n),
        "AD": a2,
        "P": ad_p_value(a2, n),
    }
    for lab in _LABELS:
        if not math.isfinite(got[lab]) or not math.isclose(
            got[lab], want[lab], rel_tol=_RTOL, abs_tol=1e-12
        ):
            return []
    return list(_ROWS)
