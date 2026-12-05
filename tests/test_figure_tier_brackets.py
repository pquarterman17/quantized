"""Group brackets under a two-tier category axis (``frontend/src/lib/tierBrackets.ts``): the span
rule pinned by ``tests/fixtures/wire/tier_brackets.json`` (the canvas loads it too), the figure
drawn with them, and the export route."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_category_axis import style_category_axis  # noqa: E402
from quantized.calc.figure_tier_brackets import tier_bracket_spans  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "tier_brackets.json").read_text(encoding="utf-8")
)
LABELS = ["lot = 1 / w = a", "lot = 1 / w = b", "lot = 2 / w = a", "lot = 2 / w = b"]


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: f"{len(c['centers'])}slots")
def test_the_spans_are_the_fixtures(case: dict[str, Any]) -> None:
    got = tier_bracket_spans(case["centers"], [tuple(r) for r in case["runs"]], case["pitch"])
    assert len(got) == len(case["spans"])
    for (lo, hi), (elo, ehi) in zip(got, case["spans"], strict=True):
        assert lo == pytest.approx(elo)
        assert hi == pytest.approx(ehi)


def _brackets(ax: Any) -> list[Any]:
    kids = ax.get_children()
    return [a for a in kids if getattr(a, "get_gid", lambda: None)() == "tier-bracket"]


def _axis(**style: Any) -> Any:
    ax = Figure().subplots()
    ax.boxplot([[1.0, 2.0]] * 4)
    outer = style_category_axis(ax, [1, 2, 3, 4], LABELS, tiered=True, **style)
    return ax, outer


def test_brackets_replace_the_separators_and_keep_the_outer_names() -> None:
    ax, outer = _axis(brackets=True)
    lines = _brackets(ax)
    assert len(lines) == 2
    assert list(outer.get_xticks()) == []  # no separator between the lots
    assert [t.get_text() for t in outer.get_xticklabels(minor=True)] == ["lot = 1", "lot = 2"]
    xs = [list(line.get_xdata()) for line in lines]
    assert xs[0][0] == pytest.approx(0.5 + 2 * 0.08) and xs[1][1] == pytest.approx(4.5 - 2 * 0.08)


def test_without_brackets_the_axis_is_as_before() -> None:
    ax, outer = _axis()
    assert not _brackets(ax)
    assert list(outer.get_xticks()) == [2.5]
    ax2, outer2 = _axis(brackets=False)
    assert list(outer2.get_xticks()) == [2.5]


def test_a_flat_axis_ignores_brackets() -> None:
    ax = Figure().subplots()
    assert style_category_axis(ax, [0, 1], ["x", "y"], brackets=True) is None


@pytest.mark.parametrize("flat", [False, True], ids=["nested", "flat"])
def test_the_export_route_reaches_brackets(flat: bool) -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    labels = ["a", "b", "c", "d"] if flat else LABELS
    body: dict[str, Any] = {"kind": "box", "fmt": "svg", "labels": labels, "data": [[1, 2, 3]] * 4}
    tiers = [] if flat else [[s.split(" / ")[0], s.split(" / ")[1]] for s in LABELS]

    def svg(extra: dict[str, Any] | None) -> str:
        style = {"rotation": 0, "tiered": not flat, "tiers": tiers or None, **(extra or {})}
        r = client.post("/api/export/statplot-figure", json={**body, "axis_style": style})
        assert r.status_code == 200, r.text
        return re.sub(r"<dc:date>[^<]*</dc:date>|[mp][0-9a-f]{10}", "", r.text)

    plain, with_brackets = svg(None), svg({"brackets": True})
    assert "tier-bracket" not in plain
    assert svg({"brackets": False}) == plain
    assert ("tier-bracket" in with_brackets) is (not flat)


def _cut(text: str, width: float) -> str:
    return text if len(text) <= width else text[: max(1, int(width) - 1)] + "…"


@pytest.mark.parametrize("case", FIX["names"], ids=lambda c: f"{c['text']}@{c['width']}")
def test_a_name_under_its_bracket_follows_the_fixture(case: dict[str, Any]) -> None:
    from quantized.calc.figure_tier_brackets import bracket_name_lines

    assert bracket_name_lines(case["text"], case["width"], len, _cut) == case["lines"]
