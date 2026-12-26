"""A see-through Origin symbol is see-through all over (F-1612)."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.curve_style_symbol import symbol_look_fields

_PALETTE = ["#000000"]


def _look(**fields: object) -> dict[str, object]:
    record = bytearray(400)
    record[310] = 0xFF  # automatic edge
    out: dict[str, object] = {"style": "scatter", "symbol": "square", "markerFill": "solid"}
    out.update(fields)
    symbol_look_fields(bytes(record), out, _PALETTE)  # type: ignore[arg-type]
    return out


def test_a_see_through_solid_symbol_has_no_opaque_edge() -> None:
    assert _look(markerAlpha=0.05)["markerEdgeWidth"] == 0.0


def test_an_opaque_symbol_and_a_stroke_glyph_keep_their_edge() -> None:
    assert "markerEdgeWidth" not in _look()
    assert "markerEdgeWidth" not in _look(markerAlpha=0.05, symbol="cross")


@pytest.mark.realdata
def test_realdata_the_light_grey_points_have_no_dark_outline() -> None:
    path = origin_corpus_dir() / "public" / "pdalcastel_IAV_Infection_CC3D_MaBoSS_2026"
    path = path / "results_and_plots" / "likelihood_profile.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    fig = next(f for f in figs if f["name"] == "Graph1")
    (faint,) = [c for c in fig["curves"] if c.get("markerAlpha") is not None]
    assert faint["markerAlpha"] == 0.051 and faint["markerEdgeWidth"] == 0.0
