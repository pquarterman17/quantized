"""The marginal plot's corner key colour bar takes the legend font in the export (the #1310
leftover: its tick labels and title kept 7 pt while the key's legends took the font).

The cases are ``fixtures/wire/stat_marginal_key_font.json``; ``Stage/statMarginalKeyFont.test.ts``
reads the same rows for the canvas key.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
CASES = json.loads((WIRE / "stat_marginal_key_font.json").read_text(encoding="utf-8"))["cases"]
MARGINAL = json.loads((WIRE / "stat_dist2_options.json").read_text(encoding="utf-8"))["marginal"][
    "colorSize"
]["request"]
STAT = "/api/export/statplot-figure"


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post(STAT, json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[0]


def _colorbar(fig: Any) -> Any:
    found = [c for ax in fig.axes for c in ax.child_axes if c.get_gid() == "marginal-key-colorbar"]
    assert len(found) == 1
    return found[0]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_colour_bar_labels_and_title_take_the_legend_font(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, {**MARGINAL, "text_fonts": {"legend": case["legend"]}})
    cax = _colorbar(fig)
    texts = [*cax.get_xticklabels(), cax.title]
    assert len(texts) == 3 and cax.title.get_text()  # two end labels and the column's name
    for t in texts:
        assert t.get_fontsize() == pytest.approx(case["colorbar_text_px"])
        assert (t.get_fontweight() == "bold") is case["bold"]
        assert (t.get_fontstyle() == "italic") is case["italic"]


def test_without_a_legend_font_the_colour_bar_keeps_its_own_size(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cax = _colorbar(_figure(monkeypatch, MARGINAL))
    assert all(t.get_fontsize() == pytest.approx(7) for t in [*cax.get_xticklabels(), cax.title])
    # A title font alone does not reach the key's colour bar either.
    only_title = _figure(monkeypatch, {**MARGINAL, "text_fonts": {"title": {"size": 30}}})
    ticks = _colorbar(only_title).get_xticklabels()
    assert all(t.get_fontsize() == pytest.approx(7) for t in ticks)
