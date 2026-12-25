"""Function names typed in another case (``SQRT(A)``), respelled.

The Python twin of ``frontend/src/lib/formulaCanonical.ts``: only a name
written as a call is touched, and only when no function has exactly that
spelling. Column letters, constants and quoted text keep their case.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

__all__ = ["canonical_calls"]

_QUOTED_OR_CALL = re.compile(
    r"""("[^"]*"?|'[^']*'?)|\b([A-Za-z_]\w*)(?=[ \t]*\()""", re.ASCII
)


def canonical_calls(expr: str, names: Sequence[str]) -> str:
    """``expr`` with each mis-cased function name replaced by the one name of
    ``names`` it matches without regard to case."""

    def swap(m: re.Match[str]) -> str:
        name = m.group(2)
        if m.group(1) is not None or name in names:
            return m.group(0)
        hits = [n for n in names if n.lower() == name.lower()]
        return hits[0] if len(hits) == 1 else name

    return _QUOTED_OR_CALL.sub(swap, expr)
