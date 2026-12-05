"""The group table under a category axis (``frontend/src/lib/axisTable.ts``): the shared column rule
pinned by ``tests/fixtures/wire/axis_table.json``, the figure drawn with it (no text touches other
text, a bracket or the figure's edge), and the export route."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_axis_table import set_x_title, table_hint, table_step  # noqa: E402
from quantized.calc.figure_category_axis import style_category_axis  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "axis_table.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIX["step"], ids=lambda c: f"{c['chars']}x{c['pitch']}")
def test_the_column_rule_is_the_fixtures(case: dict[str, Any]) -> None:
    assert table_step(case["chars"], case["char_w"], case["pitch"]) == case["step"]


@pytest.mark.parametrize("case", FIX["hints"], ids=lambda c: str(c["step"]))
def test_the_hint_is_the_fixtures(case: dict[str, Any]) -> None:
    assert table_hint(case["step"]) == case["hint"]


def _table(n: int) -> dict[str, Any]:
    return {"rows": [
        {"label": "n", "cells": [str(10 + i) for i in range(n)]},
        {"label": "mean", "cells": [f"{4.5 + i / 7:.3g}" for i in range(n)]},
        {"label": "SD", "cells": [f"{0.12 + i / 90:.3g}" for i in range(n)]},
    ]}


CASES = {
    "few": ([f"G{i}" for i in range(1, 4)], 3),
    "many": ([f"Lot {i:02d}" for i in range(1, 13)], 12),
    "long": (["Anneal 450 C for two hours in forming gas", "As deposited"], 2),
}


@pytest.mark.parametrize("name", list(CASES))
@pytest.mark.parametrize("nested", [False, True], ids=["flat", "two-tier"])
def test_no_text_touches_other_text_or_the_edge(name: str, nested: bool) -> None:
    labels, n = CASES[name]
    fig = Figure(figsize=(6, 4), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    ax.boxplot([[1.0, 2.0]] * n)
    ticks = list(range(1, n + 1))
    pairs = [("lot = A" if i < n // 2 or n < 2 else "lot = B", lab) for i, lab in enumerate(labels)]
    outer = style_category_axis(
        ax, ticks, labels, fit="auto",
        **({"tiered": True, "tiers": pairs, "brackets": True} if nested else {}),
    )
    ax._qz_slot_ticks = ticks
    set_x_title(ax, outer, "group", _table(n))
    fig.tight_layout()
    fig.canvas.draw()
    renderer = fig._get_renderer()
    texts = [t for t in ax.texts if t.get_gid() in ("axis-table-cell", "axis-table-name")]
    texts += [t for t in ax.get_xticklabels() if t.get_text()]
    if outer is not None:
        texts += [t for t in outer.get_xticklabels(minor=True) if t.get_text()]
    texts.append((outer or ax).xaxis.label)
    ext = [t.get_window_extent(renderer) for t in texts]
    for i, a in enumerate(ext):
        assert fig.bbox.x0 <= a.x0 and a.x1 <= fig.bbox.x1, texts[i].get_text()
        assert fig.bbox.y0 <= a.y0 and a.y1 <= fig.bbox.y1, texts[i].get_text()
        for j in range(i + 1, len(ext)):
            assert not a.overlaps(ext[j]), (texts[i].get_text(), texts[j].get_text())
    cells = sorted(
        (e for t, e in zip(texts, ext, strict=True) if t.get_gid() == "axis-table-cell"),
        key=lambda e: (round(e.y0), e.x0),
    )
    for a, b in zip(cells, cells[1:], strict=False):
        if round(a.y0) == round(b.y0):
            assert b.x0 - a.x1 >= 3.0  # a character's air between neighbouring cells
    names = [e for t, e in zip(texts, ext, strict=True) if t.get_gid() == "axis-table-name"]
    for nm in names:  # a row's name keeps air to the first cell of its row
        row = [c for c in cells if round(c.y0) == round(nm.y0)]
        assert row and min(c.x0 for c in row) - nm.x1 >= 3.0
    frame = ax.get_window_extent(renderer)
    assert all(e.y1 <= frame.y0 + 1e-6 for t, e in zip(texts, ext, strict=True) if t.get_gid())


def test_a_figure_without_a_table_is_unchanged() -> None:
    def draw(table: Any) -> bytes:
        fig = Figure(figsize=(4, 3), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.subplots()
        ax.boxplot([[1.0, 2.0], [2.0, 3.0]])
        ax._qz_slot_ticks = [1, 2]
        set_x_title(ax, None, "group", table)
        fig.tight_layout()
        buf = __import__("io").BytesIO()
        fig.savefig(buf, format="png")
        return buf.getvalue()

    assert draw(None) == draw(None)
    assert draw(None) != draw(_table(2))


def test_the_route_draws_the_table_and_refuses_a_wrong_one() -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    body: dict[str, Any] = {
        "kind": "box", "fmt": "svg", "labels": ["a", "b", "c"], "data": [[1, 2, 3]] * 3,
    }

    def svg(table: Any = None) -> str:
        style = {"rotation": 0, "tiered": False, **({} if table is None else {"table": table})}
        r = client.post("/api/export/statplot-figure", json={**body, "axis_style": style})
        assert r.status_code == 200, r.text
        return re.sub(r"<dc:date>[^<]*</dc:date>|[mp][0-9a-f]{10}", "", r.text)

    plain = svg()
    assert "axis-table-cell" not in plain
    drawn = svg(_table(3))
    assert "axis-table-cell" in drawn and "axis-table-name" in drawn
    wrong = {"rows": [{"label": "n", "cells": ["1"]}] * 6}
    r = client.post("/api/export/statplot-figure", json={**body, "axis_style": {"table": wrong}})
    assert r.status_code == 422
