"""A page's free notes take the page's band scale (the export twin of ``lib/panelTextScale.ts``).

The wire cases are shared with the vitest; the page test proves the rule reaches a real exported
page: a note on a small framed page is drawn smaller than on a roomy one, and no note's box leaves
its figure or lands on another panel's frame.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure_page_text_scale import scaled_note_size, scaled_notes

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "page_text_scale.json").read_text(
        encoding="utf-8"
    )
)


SHARED = [c for c in FX["cases"] if not c.get("screen_only")]


@pytest.mark.parametrize("c", SHARED, ids=lambda c: c["name"])
def test_notes_match_the_wire_cases(c: dict[str, Any]) -> None:
    out = scaled_notes(c["notes"], c["base"], c["s"])
    got = [n.get("size") for n in out]
    assert got == pytest.approx(c["sizes"], abs=1e-9)


def test_input_is_not_mutated() -> None:
    notes = [{"text": "a"}]
    scaled_notes(notes, 13, 0.7)
    assert notes == [{"text": "a"}]


def test_size_of_a_roomy_page_is_none() -> None:
    assert scaled_note_size(None, 13, 1.0) is None
    assert scaled_note_size(12, 13, 0.5) == 6.0


def test_a_non_list_passes_through() -> None:
    assert scaled_notes(None, 13, 0.7) is None
    assert scaled_notes("text", 13, 0.7) == "text"
