"""``INFO`` header lines of a Quantum Design ``.dat`` file.

Two layouts exist and both are read:

* MPMS3 / PPMS / DynaCool / VSM: ``INFO,<value>,<KEY>`` with an upper-case,
  underscore-joined key last (``INFO,7.2,SAMPLE_MASS``). A value may itself
  contain commas (``INFO,MPMS3 Release 1.1, MultiVu 2.3,APPNAME``).
* MPMS classic (MultiVu 1.x): ``INFO, <KEY>, <value>`` with the key first
  (``INFO, WEIGHT, 48.400``, ``INFO, APPNAME, MPMS MultiVu Application, Revision 1.60``).

The order is decided from the file's own evidence: a line whose FIRST field is
a known classic key reads key-first, one whose LAST field looks like a QD key
reads key-last, and a line that is both (``INFO, NAME, ABC``) follows the
majority of the file's unambiguous lines. Anything else keeps the original
``INFO,<value>,<KEY>`` reading, so a file that was already read correctly is
read the same way. Neither layout gives a unit for a mass.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

__all__ = ["parse_info_lines"]

# Keys that appear FIRST in MPMS classic INFO lines (seen in QD MultiVu 1.5x/1.6x files).
_CLASSIC_KEYS = frozenset(
    {
        "WEIGHT", "NAME", "COMMENT", "APPNAME", "SHAPE", "LENGTH", "AREA", "SIZE",
        "VOLUME", "DENSITY", "MASS", "SEQUENCE FILE", "BACKGROUND DATA FILE",
        "OPERATOR", "SAMPLE", "HOLDER", "ORIENTATION", "TEMPERATURE", "FIELD",
    }
)  # fmt: skip
_QD_KEY = re.compile(r"^[A-Z][A-Z0-9_]*$")


def _classic_key(field: str) -> str | None:
    key = field.strip().split(":", 1)[0].strip().upper()
    return key if key in _CLASSIC_KEYS else None


def _is_last_key(fields: Sequence[str]) -> bool:
    return len(fields) >= 3 and bool(_QD_KEY.match(fields[-1].strip()))


def parse_info_lines(lines: Sequence[str]) -> dict[str, str]:
    """``{key: value}`` for the ``INFO,...`` lines (each the whole stripped line)."""
    split = [ln.split(",") for ln in lines]
    votes_last = sum(1 for f in split if _is_last_key(f) and _classic_key(f[1]) is None)
    votes_first = sum(1 for f in split if _classic_key(f[1]) and not _is_last_key(f))
    prefer_first = votes_first > votes_last
    out: dict[str, str] = {}
    for f in split:
        rest = f[1:]  # drop the leading "INFO"
        first = _classic_key(rest[0]) if rest else None
        last = _is_last_key(f)
        if first and (not last or prefer_first):
            # "INFO, KEY: value" (no comma) keeps the value in the same field
            head = rest[0].strip()
            value = ",".join(rest[1:]).strip()
            if not value and ":" in head:
                value = head.split(":", 1)[1].strip()
            out[first] = value
        elif last:
            out[rest[-1].strip()] = ",".join(rest[:-1]).strip()
        elif len(f) >= 3:  # unknown layout: the original reading, unchanged
            out[f[2].strip()] = f[1].strip()
    return out
