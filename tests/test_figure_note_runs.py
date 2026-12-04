"""Colour, size, font and underline runs inside a note -- screen == export, the BACKEND half.

``frontend/src/lib/noteRunsFixture.test.ts`` pins, per case, what the canvas draws (the runs of
each line) beside the exact annotation the export request sends. matplotlib must draw the same
runs: the note keeps its plain text, undrawn, and an overlay draws the runs and the note's frame
(``calc.figure_rich_notes``).
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.text import Annotation

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_rich_notes import note_run_lines

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "note_runs.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _render(annotation: dict[str, Any], fmt: str = "png") -> tuple[Any, bytes]:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        out = real(fig, *a, **k)
        captured["bytes"] = out
        return out

    x = np.linspace(0, 20, 30)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(x, [("S", x)], fmt=fmt, overrides={"annotations": [annotation]})
    return captured["fig"], captured["bytes"]


def _overlays(fig: Any) -> list[Any]:
    return [a for a in fig.artists if type(a).__name__ == "NoteRunsOverlay"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_runs_are_the_canvas_runs(case: dict[str, Any]) -> None:
    ann = case["annotation"]
    fig, _ = _render(ann)
    overlays = _overlays(fig)
    assert len(overlays) == 1
    got = [[(r.text, r.st.get("color"), r.st.get("pt"), bool(r.st.get("u"))) for r in line]
           for line in overlays[0]._lines]
    want = [[(r["text"], r["color"], r["pt"], r["u"]) for r in line] for line in case["rows"]]
    assert got == want
    note = next(a for a in fig.axes[0].get_children() if isinstance(a, Annotation))
    assert note.get_text() == ann["text"].replace("\r\n", "\n")  # the plain text is kept, undrawn
    assert note.get_alpha() == 0.0
    assert note.get_bbox_patch() is None  # the overlay draws the frame around the runs


def test_the_runs_are_drawn_in_their_colour() -> None:
    from PIL import Image

    case = CASES[0]
    _, rich = _render(case["annotation"])
    plain_ann = {k: v for k, v in case["annotation"].items() if k != "rich"}
    _, plain = _render(plain_ann)
    a = np.asarray(Image.open(io.BytesIO(rich)).convert("RGB")).astype(int)
    b = np.asarray(Image.open(io.BytesIO(plain)).convert("RGB")).astype(int)
    red = (np.abs(a[..., 0] - 204) < 40) & (a[..., 1] < 70) & (a[..., 2] < 70)
    assert red.sum() > 15
    assert not ((np.abs(b[..., 0] - 204) < 40) & (b[..., 1] < 70) & (b[..., 2] < 70)).any()


def test_a_plain_note_is_exactly_what_it_was() -> None:
    fig, _ = _render({"x": 5.0, "y": 5.0, "text": "plain"})
    assert not _overlays(fig)


def test_a_source_for_another_text_is_ignored() -> None:
    fig, _ = _render({"x": 5.0, "y": 5.0, "text": "other", "rich": "<u>Tc</u>"})
    assert not _overlays(fig)
    note = next(a for a in fig.axes[0].get_children() if isinstance(a, Annotation))
    assert note.get_alpha() in (None, 1.0)


def test_the_line_rule_matches_the_screens() -> None:
    assert note_run_lines("<u>a</u>\nb", "a\nb") is not None
    assert note_run_lines("<u>a</u>\nb", "a\nc") is None
    assert note_run_lines("<u>a</u>", "a\nb") is None
    assert note_run_lines("plain", "plain") is None  # no span at all
    assert note_run_lines("<u>a\nb</u>", "a\nb") is None  # a tag does not cross a line
    assert note_run_lines("x" * 700, "x" * 700) is None


def test_a_malformed_rich_is_refused_by_nothing_it_is_just_ignored() -> None:
    fig, _ = _render({"x": 5.0, "y": 5.0, "text": "a", "rich": 5})
    assert not _overlays(fig)
