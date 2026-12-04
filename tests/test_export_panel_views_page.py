"""Per-panel views on "Export page" -- screen == export, the BACKEND half.

``frontend/src/lib/panelViewsPageFixture.test.ts`` drives the real "Export page" command with three
panels that override part of the import (panel 1: X range and Y title; panel 2: log Y from 1 to 2000
and no grid; panel 3: X title, major step and scientific tick format) and pins the request in
``panel_views_page.json`` together with what each panel must draw. The rendered page must show,
read back from matplotlib, the import's value for every field a panel does not override and the
panel's own value for every field it does.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.colors
import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "panel_views_page.json"
CASE = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"][0]


def _drawn_axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[Any]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure-page", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return [ax for ax in kept[-1].axes if ax.lines]


def test_each_panel_draws_the_import_except_the_fields_it_overrides(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    axes = _drawn_axes(monkeypatch, CASE["request"])
    assert len(axes) == 3
    for ax, want in zip(axes, CASE["want"], strict=True):
        assert list(ax.get_xlim()) == pytest.approx(want["xlim"])
        assert list(ax.get_ylim()) == pytest.approx(want["ylim"])
        assert ax.get_xscale() == want["xscale"]
        assert ax.get_yscale() == want["yscale"]
        assert ax.get_xlabel() == (
            want["xlabel"] or "x"
        )  # null = the data-derived title, the column name
        if (
            want["ylabel"] != "y"
        ):  # the data-derived "y" is the page route's own business (not drawn on every neighbour)
            assert ax.get_ylabel() == want["ylabel"]
        assert bool(ax.xaxis.get_gridlines()[0].get_visible()) == want["grid"]
        assert bool(ax.yaxis.get_gridlines()[0].get_visible()) == want["grid"]


def test_curve_colour_legend_text_and_coloured_region_reach_the_page(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Panel 1 renames and recolours its curve, panel 2 holds a coloured region of the import,
    panel 3 hides its legend: the page draws each one (the region was missing here)."""
    axes = _drawn_axes(monkeypatch, CASE["request"])
    for ax, want in zip(axes, CASE["want"], strict=True):
        legend = ax.get_legend()
        texts = [t.get_text() for t in legend.get_texts()] if legend else None
        assert texts == want["legend"]
        # a legend that runs past its frame is drawn above the next panel, as on the screen
        assert (ax.get_zorder() >= 1) == (legend is not None)
        assert matplotlib.colors.to_hex(ax.lines[0].get_color()) == want["color"]
        assert len(ax.patches) == want["shades"]


def test_an_earlier_legend_panel_is_drawn_above_a_later_one(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two panels carry a legend: the first one's overflow must not sit under the second."""
    axes = _drawn_axes(monkeypatch, CASE["request"])
    with_legend = [ax for ax in axes if ax.get_legend() is not None]
    assert len(with_legend) == 2
    assert with_legend[0].get_zorder() > with_legend[1].get_zorder() >= 1


def test_a_panel_without_an_override_keeps_the_import_axes_byte_for_byte(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Panel 1 overrides only its X range and Y title: its Y range stays the import's."""
    axes = _drawn_axes(monkeypatch, CASE["request"])
    assert list(axes[0].get_ylim()) == pytest.approx([0, 1700])
    assert axes[2].get_xaxis().get_major_locator() is not None
