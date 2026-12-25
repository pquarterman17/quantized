"""The placing rule of a legend box (``calc.figure_legend_spot``), from the table the screen's twin
reads too (``frontend/src/lib/legendSpot.test.ts``), and against a search of every spot."""

from __future__ import annotations

import json
import random
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from quantized.calc.figure_legend_spot import free_spot
from quantized.calc.figure_legend_texts import disc_boxes

TABLE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "legend_spot.json").read_text(encoding="utf-8")
)


def _over(x: float, y: float, w: float, h: float, boxes: list[Any]) -> bool:
    return any(x < b[2] and b[0] < x + w and y < b[3] and b[1] < y + h for b in boxes)


@pytest.mark.parametrize("case", TABLE["cases"], ids=lambda c: c["name"])
def test_the_shared_table(case: dict[str, Any]) -> None:
    x, y, covers = free_spot(
        case["want"], case["size"], case["region"], case["texts"], case["plots"], case["gap"],
        case["aside"],
    )
    assert [round(x, 4), round(y, 4)] == case["spot"]
    assert covers == case["covers"]


def test_a_circle_is_cut_as_on_screen() -> None:
    at = TABLE["disc"]
    side, left, top = at["side"], at["left"], at["top"]
    frame = SimpleNamespace(
        x0=left, y0=top, x1=left + side, y1=top + side, width=side, height=side
    )
    for got, want in zip(disc_boxes(frame), at["boxes"], strict=True):
        assert got == pytest.approx(want, abs=1e-3)


def test_it_finds_a_free_spot_wherever_there_is_one_and_never_a_farther_one() -> None:
    """Against every whole-number spot of the page."""
    rnd = random.Random(7)
    for _ in range(60):
        w, h = rnd.choice([(20, 12), (45, 30), (8, 6), (70, 20)])
        texts = [
            (x, y, x + rnd.randint(4, 30), y + rnd.randint(3, 20))
            for x, y in ((rnd.randint(0, 110), rnd.randint(0, 80)) for _ in range(9))
        ]
        want = (rnd.randint(-10, 110), rnd.randint(-10, 80))
        x, y, covers = free_spot(want, (w, h), (0, 0, 120, 90), texts)
        assert 0 <= x <= 120 - w and 0 <= y <= 90 - h
        free = [
            (i, j) for i in range(121 - w) for j in range(91 - h) if not _over(i, j, w, h, texts)
        ]
        assert (covers == 0) == bool(free)
        if free:
            assert not _over(x, y, w, h, texts)
            near = min((i - want[0]) ** 2 + (j - want[1]) ** 2 for i, j in free)
            assert (x - want[0]) ** 2 + (y - want[1]) ** 2 <= near + 1e-6
