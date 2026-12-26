"""A panel's title stands over its own panel, clear of everything else (F-1614), against the
screen's wire cases."""

from __future__ import annotations

import json
import random
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure_panel_title import CAP, Panel, Rect, legends_in_the_way, panel_titles

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "panel_titles.json").read_text(encoding="utf-8")
)


def _measure(text: str, px: float) -> float:
    return len(text) * px * float(F["glyph_em"])


def _panels(c: dict[str, Any]) -> list[Panel]:
    return [
        Panel(
            rect=tuple(p["rect"]),
            out=tuple(p.get("out", (0, 0, 0, 0))),
            title=p.get("title", ""),
            px=p.get("px", 16),
            parent=p.get("parent", -1),
            held=p.get("held", False),
            avoid=tuple(tuple(a) for a in p.get("avoid", ())),
            riding=tuple(tuple(a) for a in p.get("riding", ())),
        )
        for p in c["panels"]
    ]


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_the_rule_is_the_wire_case(c: dict[str, Any]) -> None:
    rects, titles = panel_titles(_panels(c), c["top"], c["width"], _measure)
    assert [list(r) for r in rects] == [pytest.approx(r) for r in c["rects"]]
    for got, want in zip(titles, c["titles"], strict=True):
        if want is None:
            assert got is None
            continue
        assert got is not None
        assert list(got.lines) == want["lines"] and got.cut == want["cut"]
        assert [got.px, got.left, got.top, got.width] == pytest.approx(
            [want["px"], want["left"], want["top"], want["width"]]
        )


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_a_legend_gives_way_only_to_a_title_with_no_other_place(c: dict[str, Any]) -> None:
    rects, titles = panel_titles(_panels(c), c["top"], c["width"], _measure)
    laid = [replace(p, rect=r) for p, r in zip(_panels(c), rects, strict=True)]
    way = legends_in_the_way(laid, titles, c["top"], c["width"], _measure)
    assert way == c.get("in_the_way", [])


def _hit(a: Rect, b: Rect) -> bool:
    return (
        min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]) > 1
        and min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]) > 1
    )


def test_a_title_never_lies_on_a_panel_its_texts_or_another_title() -> None:
    rng = random.Random(5)
    shown = 0
    for _ in range(400):
        cols, rows = rng.randint(1, 5), rng.randint(1, 5)
        w, h = rng.uniform(300, 1300) / cols, rng.uniform(300, 900) / rows
        left, low = rng.uniform(0, 0.3) * w, rng.uniform(0, 0.3) * h
        panels = [
            Panel(
                rect=(c * w + left, r * h + 0.05 * h, w - left, h * 0.95 - low),
                out=(left, 0, 0, low),
                title=" ".join("word" * rng.randint(1, 3) for _ in range(rng.randint(0, 9))),
                px=rng.uniform(8, 30),
            )
            for r in range(rows)
            for c in range(cols)
        ]
        rects, titles = panel_titles(panels, 0, w * cols, _measure)
        boxes = [
            (t.left, t.top, t.width, len(t.lines) * 1.25 * t.px) if t else None for t in titles
        ]
        for i, b in enumerate(boxes):
            assert rects[i][3] >= (1 - CAP) * panels[i].rect[3] - 1e-6
            assert rects[i][1] + rects[i][3] == pytest.approx(sum(panels[i].rect[1::2]))
            if b is None:
                continue
            shown += 1
            t = titles[i]
            assert t is not None and all("…" not in line for line in t.lines[:-1])
            assert b[1] >= -0.5 and b[0] >= rects[i][0] - 1e-6
            assert b[0] + b[2] <= rects[i][0] + rects[i][2] + 1e-6
            for j, (r, p) in enumerate(zip(rects, panels, strict=True)):
                outer = (r[0] - p.out[0], r[1], r[2] + p.out[0], r[3] + p.out[3])
                assert not _hit(b, outer)
                assert j == i or boxes[j] is None or not _hit(b, boxes[j])  # type: ignore[arg-type]
        again, same = panel_titles(  # a second pass over the made room changes nothing
            [Panel(r, p.out, p.title, p.px) for r, p in zip(rects, panels, strict=True)],
            0, w * cols, _measure, reserve=False,
        )
        assert again == rects and same == titles
    assert shown > 1000
