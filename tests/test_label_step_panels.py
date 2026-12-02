"""Thinned category labels in faceted panels and in the magnifier inset: a panel that hides labels
says so on that panel, and an inset thins by the slots that are VISIBLE after its zoom.

Rule chosen for the inset: the step comes from the visible categories only (the axis width over
the zoomed span), and the kept labels are counted from the FIRST visible category, so the label at
the left edge of the view always shows. The screen paints an inset as its own plot of the visible
run (``statInsetSlice``), so its pitch and its first label are the same two numbers."""

from __future__ import annotations

from typing import Any

import matplotlib
import numpy as np
import pytest

from quantized.calc import figure_categorical, figure_facets

matplotlib.use("Agg")

TURNED = {"rotation": 90}


@pytest.fixture
def figs(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """The figures the renderers build, captured at ``savefig_bytes`` (nothing is encoded)."""
    out: list[Any] = []

    def grab(fig: Any, *_a: Any, **_k: Any) -> bytes:
        fig.canvas.draw()
        out.append(fig)
        return b""

    monkeypatch.setattr(figure_facets, "savefig_bytes", grab)
    monkeypatch.setattr(figure_categorical, "savefig_bytes", grab)
    return out


def _shown(ax: Any) -> list[str]:
    return [t.get_text() for t in ax.get_xticklabels() if t.get_text()]


def _bar_panel(n: int, label: str) -> dict[str, Any]:
    return {"label": label, "groups": [f"g{i}" for i in range(n)], "series": ["s"],
            "values": [[float(i + 1)] for i in range(n)]}


def test_a_faceted_bar_export_marks_the_thinned_panel_only(figs: list[Any]) -> None:
    figure_facets.render_categorical_facets_figure(
        [_bar_panel(40, "crowded"), _bar_panel(3, "roomy")], axis_style=TURNED,
        width_in=5.0, height_in=3.0, fmt="png", dpi=60,
    )
    crowded, roomy = figs[0].axes[0], figs[0].axes[1]
    assert 0 < len(_shown(crowded)) < 40
    assert crowded.get_xlabel().startswith("1 in ")
    assert _shown(roomy) == ["g0", "g1", "g2"] and roomy.get_xlabel() == ""


def test_a_faceted_box_export_marks_the_thinned_panel_only(figs: list[Any]) -> None:
    rng = np.random.default_rng(4)

    def panel(n: int, label: str) -> dict[str, Any]:
        return {"label": label, "data": [rng.normal(i, 1, 6).tolist() for i in range(n)],
                "labels": [f"g{i}" for i in range(n)]}

    figure_facets.render_stat_facets_figure(
        [panel(40, "crowded"), panel(3, "roomy")], default_kind="box", axis_style=TURNED,
        width_in=5.0, height_in=3.0, fmt="png", dpi=60,
    )
    crowded, roomy = figs[0].axes[0], figs[0].axes[1]
    assert 0 < len(_shown(crowded)) < 40 and crowded.get_xlabel().startswith("1 in ")
    assert _shown(roomy) == ["g0", "g1", "g2"] and roomy.get_xlabel() == ""


def _visible(inset: Any) -> list[str]:
    """The inset's labels at ticks inside its view."""
    lo, hi = inset.get_xlim()
    pairs = zip(inset.get_xticklabels(), inset.get_xticks(), strict=True)
    return [t.get_text() for t, x in pairs if lo <= x <= hi]


def _inset_spec(lo: float, hi: float, n: int) -> dict[str, Any]:
    return {"domain": {"x": [-0.5, n - 0.5], "y": [0.0, float(n)]}, "at": [0.55, 0.05, 0.4, 0.4],
            "x": [lo, hi], "y": [0.0, float(n)], "lines": True}


def _bars(n: int, inset: dict[str, Any] | None) -> Any:
    figure_categorical.render_categorical_figure(
        [f"g{i}" for i in range(n)], ["s"], [[float(i + 1)] for i in range(n)],
        axis_style=TURNED, width_in=6.0, height_in=4.0, fmt="png", dpi=60, inset=inset,
    )


def test_an_inset_over_three_of_thirty_turned_categories_draws_all_three(figs: list[Any]) -> None:
    _bars(30, _inset_spec(4.5, 7.5, 30))  # categories 5, 6, 7 (g5 to g7) fill the inset
    inset = figs[0].axes[0].child_axes[0]
    visible = _visible(inset)
    assert visible == ["g5", "g6", "g7"]


def test_an_inset_keeps_a_visible_label_whatever_its_index(figs: list[Any]) -> None:
    _bars(30, _inset_spec(24.5, 28.5, 30))  # categories 25 to 28: index 25 divides no step
    inset = figs[0].axes[0].child_axes[0]
    visible = _visible(inset)
    assert visible and visible[0] == "g25"  # counted from the first visible category


def test_few_categories_are_unchanged_in_facets_and_inset(figs: list[Any]) -> None:
    figure_facets.render_categorical_facets_figure(
        [_bar_panel(4, "a"), _bar_panel(5, "b")], axis_style=TURNED,
        width_in=8.0, height_in=3.0, fmt="png", dpi=60,
    )
    for ax, n in zip(figs[0].axes[:2], (4, 5), strict=True):
        assert _shown(ax) == [f"g{i}" for i in range(n)] and ax.get_xlabel() == ""
    _bars(4, _inset_spec(0.5, 2.5, 4))
    inset = figs[1].axes[0].child_axes[0]
    visible = _visible(inset)
    assert visible == ["g1", "g2"] and inset.get_xlabel() == ""
