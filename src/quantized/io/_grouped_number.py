"""The one definition of a US thousands-grouped number (``1,000.5``).

Shared by :mod:`quantized.io._us_grouped` (which converts provable columns) and
:mod:`quantized.io._delimiter_vote` (which must not mistake the grouping comma
for the file's delimiter). Kept import-free so neither of them cycles.
"""

from __future__ import annotations

import re

__all__ = ["GROUPED", "is_us_grouped"]

GROUPED = re.compile(r"^(?P<sign>[+-]?)(?P<num>[1-9]\d{0,2}(?:,\d{3})+(?P<frac>\.\d+)?)$")


def is_us_grouped(cell: str) -> bool:
    """Whether ``cell`` is a US-grouped number (``1,000.5``, ``12,345``)."""
    return GROUPED.match(cell) is not None
