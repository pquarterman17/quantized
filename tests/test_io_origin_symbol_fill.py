"""What an open symbol shows, its edge thickness and its two colours (F-1800).

The table is Origin's own pictures of the ``symbol_fill`` specimens (``tools/plot_corpus``): one
line + symbol plot, a thick line behind every symbol, one setting changed per picture.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.curve_style_symbol import HAIRLINE_PT
from quantized.io.origin_project.element_scale import apply_element_scale
from test_io_origin_curve_looks import AUTO, LINE, LINE_SYMBOL, MEMBER, SCATTER, record

NONE = 0xFFFFFFFC
RED, BLUE = 0x010000FF, 0x01FF0000  # ocolor 0x01BBGGRR
FALCON = "public/falcon-sqh_TSTE-dec_dispatch_EPN_DHN/figures.opju"
DOTS = (
    "public/huangchaohitsz-crypto_Source-Data_Toward-observing-interstitial-hydrogen-in-solution"
    "-in-metal-lattices/Extended Data Fig. 6.opju"
)


@pytest.mark.parametrize("style", [LINE_SYMBOL, SCATTER])
@pytest.mark.parametrize("interior", [1, 2])
def test_an_open_symbol_shows_its_fill_colour(style: int, interior: int) -> None:
    auto = style_fields(record(style=style, interior=interior, symbol_color=RED))
    assert auto["markerFill"] == "solid" and auto["markerFillColor"] == "#FFFFFF"
    none = style_fields(record(style=style, interior=interior, symbol_color=RED, fill_color=NONE))
    assert none["markerFill"] == "hollow" and "markerFillColor" not in none
    own = style_fields(record(style=style, interior=interior, symbol_color=RED, fill_color=BLUE))
    assert own["markerFill"] == "solid" and own["markerFillColor"] == "#0000FF"
    palette = style_fields(record(style=style, interior=interior, symbol_color=RED, fill_color=1))
    assert palette["markerFillColor"] == "#FF0000"  # the classic list, 0-based on disk


def test_a_hollow_symbol_has_no_body_whatever_its_fill_colour() -> None:
    for fill in (AUTO, NONE, BLUE, 1):
        out = style_fields(record(interior=3, symbol_color=RED, fill_color=fill))
        assert out["markerFill"] == "hollow" and "markerFillColor" not in out


def test_a_solid_symbol_ignores_its_fill_colour() -> None:
    for fill in (AUTO, NONE, BLUE):
        out = style_fields(record(interior=0, symbol_color=RED, line_color=RED, fill_color=fill))
        assert out["markerFill"] == "solid" and "markerFillColor" not in out
        assert out["color"] == "#FF0000"


def test_a_fill_that_is_not_one_colour_draws_no_body() -> None:
    """``0x00080066`` (a colour per point) is no palette index: nothing is claimed for the body."""
    out = style_fields(record(interior=1, symbol_color=RED, fill_color=0x00080066))
    assert out["markerFill"] == "hollow" and "markerFillColor" not in out


def test_the_dot_centre_is_the_open_symbol_with_a_small_dot() -> None:
    out = style_fields(record(interior=2, symbol_color=RED))
    assert out["markerInterior"] == "smalldot" and out["markerFillColor"] == "#FFFFFF"
    assert "markerInterior" not in style_fields(record(interior=1, symbol_color=RED))
    plus = style_fields(record(kind=6, interior=2, symbol_color=RED))  # an open glyph: no inside
    assert "markerInterior" not in plus


def test_no_symbols_no_body() -> None:
    for interior in (1, 2, 3):
        assert "markerFillColor" not in style_fields(record(size500=0, interior=interior))
        assert "markerFill" not in style_fields(record(style=LINE, interior=interior))


@pytest.mark.parametrize(("n", "want"), [(20, 0.6), (40, 1.2), (60, 1.8), (100, 3.0)])
def test_the_edge_thickness_is_n_percent_of_the_half_size(n: int, want: float) -> None:
    out = style_fields(record(interior=1, symbol_color=RED, term=n))  # size 6 pt
    assert out["markerEdgeWidth"] == pytest.approx(want)
    assert style_fields(record(interior=3, term=n))["markerEdgeWidth"] == pytest.approx(want)


def test_an_automatic_or_unseen_edge_states_no_thickness() -> None:
    assert "markerEdgeWidth" not in style_fields(record(interior=1, term=255))
    assert "markerEdgeWidth" not in style_fields(record(interior=0, term=40))  # solid: not seen
    assert "markerEdgeWidth" not in style_fields(record(interior=1, term=176))  # no percent
    assert "markerEdgeWidth" not in style_fields(record(kind=20, interior=1, term=40))  # sphere
    assert style_fields(record(interior=1, term=0))["markerEdgeWidth"] == HAIRLINE_PT


def test_the_edge_thickness_follows_the_layers_element_scale() -> None:
    curve = style_fields(record(interior=1, symbol_color=RED, term=40))
    fig = apply_element_scale([{"element_scale": 0.5, "curves": [dict(curve)]}])[0]
    assert fig["curves"][0]["symbolSize"] == pytest.approx(3.0)
    assert fig["curves"][0]["markerEdgeWidth"] == pytest.approx(0.6)


def test_an_open_symbol_on_a_line_of_another_colour_keeps_both() -> None:
    out = style_fields(record(interior=1, symbol_color=RED, line_color=BLUE))
    assert out["color"] == "#0000FF" and out["markerEdge"] == "#FF0000"
    assert out["markerFillColor"] == "#FFFFFF"
    hollow = style_fields(record(interior=3, symbol_color=RED, line_color=BLUE))
    assert hollow["color"] == "#0000FF" and hollow["markerEdge"] == "#FF0000"
    assert hollow["markerFill"] == "hollow"


def test_a_solid_body_is_the_edge_colour_where_the_fill_is_automatic_or_none() -> None:
    for fill in (AUTO, NONE):
        out = style_fields(
            record(interior=0, symbol_color=RED, line_color=BLUE, fill_color=fill, role=MEMBER)
        )
        assert out["color"] == "#0000FF" and out["markerEdge"] == "#FF0000"
        assert out["markerFillColor"] == "#FF0000"
    # a fill colour of its own on a solid symbol: nothing claimed for the body, as before
    own = style_fields(record(interior=0, symbol_color=RED, line_color=BLUE, fill_color=0x0100FF00))
    assert own["markerEdge"] == "#FF0000" and "markerFillColor" not in own


def test_a_group_member_with_an_edge_thickness_is_not_split() -> None:
    """Its group may step the line colour through a list the record does not hold: the dword is
    the head's (129 plots of one corpus page, whose picture is a colour ramp). The head and a plot
    of its own are split."""
    for role, split in ((MEMBER, False), (0x10, False), (0x11, False), (0x29, True), (0x09, True)):
        out = style_fields(
            record(interior=0, symbol_color=RED, line_color=BLUE, term=40, role=role)
        )
        assert ("markerEdge" in out) is split, hex(role)
        assert out["color"] == ("#0000FF" if split else "#FF0000")
    # a member whose edge is automatic is split, as it always was (F-434)
    out = style_fields(record(interior=0, symbol_color=RED, line_color=BLUE, role=MEMBER))
    assert out["markerEdge"] == "#FF0000"


def _curves(rel: str, page: str) -> list[dict[str, object]]:
    path: Path = origin_corpus_dir() / rel
    if not has_project(path):
        pytest.skip(f"{rel} absent")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    return [c for f in payload["figures"] if f.get("name") == page for c in f["curves"]]


@pytest.mark.realdata
def test_realdata_a_hollow_symbol_page_is_not_filled() -> None:
    """falcon ``Powergeneration``: the plots Origin reads back as interior 3 drew solid circles."""
    hollow = [c for c in _curves(FALCON, "Powergeneration") if c.get("markerFill") == "hollow"]
    assert hollow and all("markerFillColor" not in c for c in hollow)


@pytest.mark.realdata
def test_realdata_the_dot_centre_page_is_open_with_a_dot() -> None:
    dots = [c for c in _curves(DOTS, "SE_Figure") if c.get("markerInterior") == "smalldot"]
    assert len(dots) >= 3
    assert all(c["markerFill"] == "solid" and c["markerFillColor"] == "#FFFFFF" for c in dots)


def test_a_sphere_keeps_its_opacity_whatever_its_interior() -> None:
    """The shaded sphere ignores the interior (F-715): its opacity is a solid symbol's. An open,
    dot-centre or hollow symbol of another shape states none (not proven for them)."""
    for interior in (0, 1, 2, 3):
        out = style_fields(record(kind=20, interior=interior, alpha_byte=128))
        assert out["markerAlpha"] == pytest.approx(0.498, abs=0.001), interior
    for interior in (1, 2, 3):
        assert "markerAlpha" not in style_fields(record(interior=interior, alpha_byte=128))
