"""Every "Quantized does not read this" text must reach the user.

The app shows a refusal in its import message only for a file whose own text is the advice
(``saysWhatToDo`` in ``frontend/src/lib/importFailureHint.ts``): the extension is on its list of
binary containers, or the text names FermiViewer. Anything else reads "the file couldn't be
parsed" and offers the Import wizard, which cannot open such a file.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from quantized.io.registry_hints import UNSUPPORTED_HINTS

_TS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "lib" / "importFailureHint.ts"
# A text format: the wizard can open a damaged one.
_WIZARD_CAN_TRY = {".msa"}


def _binary_exts() -> set[str]:
    text = _TS.read_text(encoding="utf-8")
    body = text.split("new Set([", 1)[1].split("]);", 1)[0]
    return set(re.findall(r'"(\.[^"]+)"', body))


@pytest.mark.parametrize("ext", sorted(set(UNSUPPORTED_HINTS) - _WIZARD_CAN_TRY))
def test_the_app_shows_the_refusal(ext: str) -> None:
    assert ext in _binary_exts() or "FermiViewer" in UNSUPPORTED_HINTS[ext]
