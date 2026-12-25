"""Polarized reflectivity error columns: ``dR++`` is the error of ``R++``.

The Python twin of ``frontend/src/lib/errorSpinPairs.ts``. Exact names only:
a ``dR<state>`` column pairs with the ONE ``R<state>`` column of the sheet,
and with nothing when there is more than one. With NO column of that state
the name says nothing here (``dR_up`` or "dR mm" beside a plain ``R``), and
the ordinary label rule applies.

Pure ``io`` layer -- no fastapi/pydantic imports.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

__all__ = ["spin_error_pairs"]

_ERROR_NAME = re.compile(
    r"d[\s_]*(r[\s_]*(?:\+\+|--|\+-|-\+|pp|mm|pm|mp|po|mo|uu|dd|ud|du|(?:up|down){1,2}))"
)


def _squash(label: str) -> str:
    return re.sub(r"[\s_]+", "", label.strip().lower())


def spin_error_pairs(labels: Sequence[str]) -> dict[int, int]:
    """For every ``dR<state>`` column: the index of its ``R<state>`` column, or
    -1 when several carry that name; one with no ``R<state>`` is not listed."""
    names = [_squash(x) for x in labels]
    out: dict[int, int] = {}
    for ch, label in enumerate(labels):
        m = _ERROR_NAME.fullmatch(label.strip().lower())
        if not m:
            continue
        want = _squash(m.group(1))
        hits = [i for i, n in enumerate(names) if n == want]
        if hits:
            out[ch] = hits[0] if len(hits) == 1 else -1
    return out
