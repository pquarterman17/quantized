"""A bar shaded by LIGHTNESS (shading mode 1): the record's fields and the ramp (ledger F-1390).

Origin's specimens (``tools/plot_corpus/variant_recipes_o35.py``, family ``bar_gradient_light``)
saved the mode in byte 200 bit 5, the lightness in byte 218 and the fill colour in dword 194; the
pictures fixed the ramp (HSL end colour, linear light, a normal-curve weight). Synthetic shapes run
in CI; the ``realdata`` anchor reads the corpus pages in place.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project.curve_style_bar import bar_fields
from quantized.io.origin_project.opju_bar_lightness import (
    lightness_gradient,
    lightness_stops,
    weight,
)

PALETTE = ["#000000"] * 24


def _entries(stops: str) -> list[tuple[int, int, int]]:
    return [
        (int(stops[i : i + 2], 16), int(stops[i + 2 : i + 4], 16), int(stops[i + 4 : i + 6], 16))
        for i in range(0, len(stops), 6)
    ]


def _record(
    b200: int = 0x20, light: int = 25, rgb: tuple[int, int, int] = (255, 128, 0), b217: int = 0
) -> bytes:
    rec = bytearray(519)
    rec[76], rec[200], rec[217], rec[218] = 203, b200, b217, light
    rec[194:198] = bytes((*rgb, 1))  # a direct colour: R, G, B, kind 1
    return bytes(rec)


def test_the_weight_is_a_symmetric_s_curve_over_the_bar() -> None:
    assert weight(0.0) == pytest.approx(0.0, abs=1e-12)
    assert weight(1.0) == pytest.approx(1.0, abs=1e-12)
    assert weight(0.5) == pytest.approx(0.5)
    assert weight(0.1) + weight(0.9) == pytest.approx(1.0)
    # measured on Origin's pictures (linear-light share of the end colour)
    for t, w in ((0.1, 0.033), (0.2, 0.096), (0.3, 0.197), (0.4, 0.336), (0.8, 0.903)):
        assert weight(t) == pytest.approx(w, abs=0.006)


def test_lightness_ends_are_black_the_colour_and_white() -> None:
    rgb = (255, 128, 0)
    black, solid, white = (_entries(lightness_stops(rgb, n) or "") for n in (0, 50, 100))
    assert len(black) == 256 and black[0] == (255, 128, 0) and black[-1] == (0, 0, 0)
    assert set(solid) == {(255, 128, 0)}
    assert white[0] == (255, 128, 0) and white[-1] == (255, 255, 255)


def test_the_end_colour_keeps_hue_and_saturation_hsl() -> None:
    # Origin's pictures: green at 25 ends at (0, 128, 0); a teal whose own lightness is 25 % does
    # not move at 25; a pale colour (78 %) is not lightened by 75 (a per-channel mix would be)
    assert _entries(lightness_stops((0, 255, 0), 25) or "")[-1] == (0, 128, 0)
    assert _entries(lightness_stops((20, 90, 110), 25) or "")[-1] == (20, 88, 108)
    assert _entries(lightness_stops((230, 200, 170), 75) or "")[-1] == (226, 191, 156)


def test_the_blend_is_in_linear_light() -> None:
    mid = _entries(lightness_stops((0, 255, 0), 0) or "")[128]  # t = 0.5: half of each, linear
    assert mid[1] == pytest.approx(255 * 0.5 ** (1 / 2.2), abs=2)  # 186, not 128


@pytest.mark.parametrize("light", [-1, 101, 255])
def test_a_lightness_past_a_percentage_draws_nothing(light: int) -> None:
    assert lightness_stops((255, 0, 0), light) is None


def test_the_record_gives_a_gradient_and_keeps_the_colour() -> None:
    out = bar_fields(_record(0x20 | 3, light=25), PALETTE)
    assert out["barFill"] == "gradient" and out["color"] == "#FF8000"
    grad = out["barGradient"]
    assert isinstance(grad, dict) and grad["dir"] == 3
    assert grad["stops"] == lightness_stops((255, 128, 0), 25)


@pytest.mark.parametrize(
    "rec",
    [
        _record(0x00),  # solid fill
        _record(0x40),  # mode 2 (two colours): still booked
        _record(0x60),  # mode 3
        _record(0x20, b217=2),  # mode 5 (217 = 2): a colour-map family, not lightness
        _record(0x20, b217=1),  # byte 217 = 1: the SOP_meas fill nobody reproduced
        _record(0x28),  # direction 8: no picture fits the table
        _record(0x20 | 9),
        _record(0x20, light=101),
    ],
)
def test_no_other_record_claims_a_lightness_ramp(rec: bytes) -> None:
    assert "barGradient" not in bar_fields(rec, PALETTE)


def test_a_palette_fill_is_shaded_too_and_a_colourless_one_is_not() -> None:
    rec = bytearray(_record(0x20, light=30))
    rec[194:198] = (2).to_bytes(4, "little")  # palette entry 2
    palette = ["#000000", "#111111", "#2468AC"] + ["#000000"] * 21
    out = bar_fields(bytes(rec), palette)
    assert out["color"] == "#2468AC"
    assert out["barGradient"]["stops"] == lightness_stops((0x24, 0x68, 0xAC), 30)  # type: ignore[index]
    assert lightness_gradient(bytes(rec), None) is None


_CATCH = "public/toshik-dhanurkar_surface-hydrology-catchment-analysis/catchments/Catchment A.opju"


@pytest.mark.realdata
def test_realdata_catchment_a_bars_are_shaded_by_their_lightness() -> None:
    from origin_corpus import has_project, origin_corpus_dir
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = origin_corpus_dir() / _CATCH
    if not has_project(path):
        pytest.skip("corpus absent")
    raw = path.read_bytes()
    prim, books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=prim)
    got = {
        f["name"]: c for f in figs for c in f["curves"] if "barGradient" in c
    }  # Graph1 red / 30, Graph2 blue / 0, Graph6 green (palette) / 71 and direction 4
    assert set(got) == {"Graph1", "Graph2", "Graph6"}
    for name, colour, direction, end in (
        ("Graph1", "#FF0000", 0, "990000"),
        ("Graph2", "#0000FF", 0, "000000"),
        ("Graph6", "#008000", 4, "6bff6b"),
    ):
        curve = got[name]
        assert curve["barFill"] == "gradient" and curve["color"] == colour
        grad = curve["barGradient"]
        assert grad["dir"] == direction and len(grad["stops"]) == 1536
        assert grad["stops"][:6] == colour[1:].lower() and grad["stops"][-6:] == end


def test_a_gradient_that_was_read_is_not_named_as_undecoded() -> None:
    from quantized.io.origin_project.fidelity import assess_origin_figures

    def codes(curve: dict) -> list[str]:  # type: ignore[type-arg]
        fig = {"name": "Graph1", "layer": 1, "curves": [{"y": "B", "style": "line", **curve}]}
        figures, _manifest = assess_origin_figures([fig], container="opju")
        return [o for f in figures for o in f["fidelity"]["omissions"]]

    grad = {"dir": 0, "stops": lightness_stops((255, 0, 0), 30)}
    assert "bar_fill_not_decoded" not in codes({"barFill": "gradient", "barGradient": grad})
    assert "bar_fill_not_decoded" in codes({"barFill": "gradient"})  # nothing read: still said
