"""The frontend's magnetic-SLD unit factor (lib/reflMagUnit.ts) rests on refl1d's own constant.

refl1d is a sibling checkout (read only); without it the test is skipped. The constant is compared by
text, so a change on either side is caught here.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TS = ROOT / "frontend" / "src" / "lib" / "reflMagUnit.ts"
_REL = Path("refl1d") / "refl1d" / "lib" / "python" / "magnetic.py"
# the sibling checkout, from the repo or from a worktree of it
REFL1D = next((p / _REL for p in ROOT.parents if (p / _REL).is_file()), ROOT.parent / _REL)


def test_b2sld_is_refl1ds() -> None:
    mine = re.search(r"export const B2SLD = ([0-9.]+);", TS.read_text(encoding="utf8"))
    assert mine
    if not REFL1D.is_file():
        pytest.skip("../refl1d is not checked out")
    theirs = re.search(r"^B2SLD = ([0-9.]+)", REFL1D.read_text(encoding="utf8"), re.MULTILINE)
    assert theirs
    assert float(mine.group(1)) == float(theirs.group(1))
