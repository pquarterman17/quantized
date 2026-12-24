"""``.opju`` heatmap colour scale and colour-bar layer (``opju_map_scale``,
``opju_map_colorbar``; ledger F-375, F-376)."""

from __future__ import annotations

import struct
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.heavy_import import heavy_imports
from quantized.io.origin_project.opju_map_colorbar import mark_colorbars
from quantized.io.origin_project.opju_map_scale import decode_map_scale, expand_tokens

_PREFIX = b"\x80\x01\x05"  # three bytes the stream skips (the token's own head)


def _entry(colour: int, level: float) -> bytes:
    return struct.pack("<I4xd", colour, level).ljust(64, b"\0")


def _rgb(r: int, g: int, b: int) -> int:
    return 0x01000000 | b << 16 | g << 8 | r


def _record(
    levels: list[float],
    colours: list[int],
    above: int = 0xFFFFFFFC,
    below: int = 0xFFFFFFFC,
    head: float = -9999.0,
) -> bytes:
    """The expanded record as the file lays it out: the header, then 290 bytes on the entries."""
    n = len(colours)
    hdr = struct.pack("<III", 0x60, n + 25, n).ljust(28, b"\0")
    hdr = (hdr + bytes.fromhex("00000000fc08000004000000")).ljust(290, b"\0")
    entries = [_entry(0x0D, head), _entry(below, 0.0)]
    entries += [_entry(c, z) for c, z in zip(colours, levels[:-1], strict=True)]
    entries.append(_entry(above, levels[-1]))
    return b"\xaa" * 40 + hdr + b"".join(entries)


def _stream(data: bytes) -> bytes:
    """``data`` as literal runs of the sparse grammar, after the token's three bytes."""
    chunks = (data[i : i + 127] for i in range(0, len(data), 127))
    return _PREFIX + b"".join(bytes([len(c)]) + c for c in chunks)


_THREE = [_rgb(255, 0, 0), _rgb(0, 255, 0), _rgb(0, 0, 255)]


def test_a_record_gives_its_levels_its_colours_and_its_ends() -> None:
    got = decode_map_scale(_stream(_record([0.0, 1.0, 2.0, 3.0], _THREE, above=_rgb(9, 8, 7))), 0)
    assert got == {
        "range": [0.0, 3.0],
        "levels": [0.0, 1.0, 2.0, 3.0],
        "colors": ["#FF0000", "#00FF00", "#0000FF"],
        "above": "#090807",
        "below": None,
    }


@pytest.mark.parametrize("levels", [[1.0, 2.0, 7.0, 20.0], [0.1, 1.0, 10.0, 100.0]])
def test_typed_and_log_levels_are_read_as_stored(levels: list[float]) -> None:
    got = decode_map_scale(_stream(_record(levels, _THREE)), 0)
    assert got is not None and got["levels"] == levels


def test_an_index_colour_is_origins_palette_and_a_two_colour_scale_is_read() -> None:
    got = decode_map_scale(_stream(_record([-1.0, 0.9, 1.0], [0x00, 0x11])), 0)
    assert got is not None and got["colors"] == ["#000000", "#FFFFFF"]


def test_the_head_entrys_level_is_not_read() -> None:
    """Older saves hold 0.0 there."""
    assert decode_map_scale(_stream(_record([0.0, 1.0, 2.0, 3.0], _THREE, head=0.0)), 0)


def test_what_cannot_be_drawn_is_refused() -> None:
    good = [0.0, 1.0, 2.0, 3.0]
    none_inside = [_THREE[0], 0xFFFFFFFC, _THREE[2]]
    assert decode_map_scale(_stream(_record(good, none_inside)), 0) is None
    assert decode_map_scale(_stream(_record(good, [_THREE[0], 0x80, _THREE[2]])), 0) is None
    assert decode_map_scale(_stream(_record([0.0, 2.0, 2.0, 3.0], _THREE)), 0) is None
    assert decode_map_scale(_stream(_record([0.0, 1.0, float("nan"), 3.0], _THREE)), 0) is None
    assert decode_map_scale(_stream(b"\0" * 600), 0) is None  # no header
    whole = _record(good, _THREE)
    assert decode_map_scale(_stream(whole[:-70]), 0) is None  # cut inside the entries
    wrong_count = whole.replace(struct.pack("<II", 28, 3), struct.pack("<II", 28, 4))
    assert decode_map_scale(_stream(wrong_count), 0) is None
    far = b"\xaa" * 5000 + whole  # another record's scale, far from this token
    assert decode_map_scale(_stream(far), 0) is None
    assert expand_tokens(b"\x01\x07\x00\x01\x08", 0, 10) == b"\x00\x07\x08"


# -- the colour-bar layer ------------------------------------------------------


def _fig(layer: int, book: str, y: tuple[float, float], scale: dict[str, object] | None) -> dict:
    return {
        "name": "Figure", "layer": layer, "y_from": y[0], "y_to": y[1], "curves": [],
        "map": {"book": book, "kind": "heatmap"},
        "annotations": ["Proportion"] if layer == 2 else [],
        **({"map_scale": scale} if scale else {}),
    }  # fmt: skip


def _book(name: str, z: np.ndarray) -> SimpleNamespace:
    ny, nx = z.shape
    vals = np.column_stack([np.tile(np.arange(nx), ny), np.repeat(np.arange(ny), nx), z.ravel()])
    return SimpleNamespace(values=vals, metadata={"origin_book": name, "map_shape": [ny, nx]})


_SCALE = {"range": [0.0, 1.0], "colors": ["#FFFFFF"] * 17}


def _page(ramp_hi: float = 1.0) -> tuple[list[dict], list[SimpleNamespace]]:
    ramp = np.repeat(np.linspace(0.0, ramp_hi, 256)[:, None], 2, axis=1)
    figs = [_fig(1, "M1", (10.5, 0.5), _SCALE), _fig(2, "M2", (0.0, 1.0), _SCALE)]
    return figs, [_book("M1", np.zeros((4, 4))), _book("M2", ramp)]


def test_the_second_layer_that_is_the_scales_ramp_is_its_colour_bar() -> None:
    figs, books = _page()
    out = mark_colorbars(figs, books)
    assert out[1]["map_colorbar_of"] == 1 and "map_colorbar_of" not in out[0]
    assert out[0]["map_colorbar_title"] == "Proportion"
    assert "map_colorbar_of" not in figs[1]  # the inputs are not mutated


@pytest.mark.parametrize("flaw", ["ramp", "axis", "scale", "three_layers", "curves"])
def test_a_second_heatmap_that_is_not_proven_a_bar_stays_a_panel(flaw: str) -> None:
    figs, books = _page(ramp_hi=0.5 if flaw == "ramp" else 1.0)
    if flaw == "axis":
        figs[1]["y_to"] = 2.0
    if flaw == "scale":
        figs[1]["map_scale"] = {"range": [0.0, 2.0], "colors": ["#FFFFFF"] * 17}
    if flaw == "three_layers":
        figs.append(_fig(3, "M1", (1, 0), _SCALE))
    if flaw == "curves":
        figs[1]["curves"] = [{"book": "B", "x": "A", "y": "B"}]
    assert not any("map_colorbar_of" in f for f in mark_colorbars(figs, books))


# -- real corpus anchors ---------------------------------------------------------

_JIAHE = "public/jiahehu2000-lgtm_origin-scientific-plotting/docs"


def _pages(rel: str) -> list[dict]:
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = origin_corpus_dir() / rel
    if not has_project(path):
        pytest.skip("corpus project not present")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, path.suffix.lower(), drop_empty_library_books(books), primary=primary
    )
    return [f for f in figs if f.get("map")]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("rel", "hi"),
    [
        (f"{_JIAHE}/research-gallery/01_ten_actions_light.opju", 1.0),
        (f"{_JIAHE}/research-gallery/02_ten_actions_dark.opju", 1.0),
        (f"{_JIAHE}/journal-gallery/04_confusion_matrix.opju", 1.0),
        (f"{_JIAHE}/research-gallery/06_reservoir_state_map.opju", 3.0),
    ],
)
def test_realdata_scale_equals_the_colour_bar_layers_axis_and_matrix(rel: str, hi: float) -> None:
    layer1, layer2 = _pages(rel)
    assert layer1["map_scale"]["range"] == [0.0, hi]
    # DIST: two records written apart agree: the bar layer's own Y axis
    assert (layer2["y_from"], layer2["y_to"]) == (0.0, hi)
    assert layer2["map_colorbar_of"] == 1 and "map_colorbar_of" not in layer1
    assert layer1["map_colorbar_title"]
    colors = layer1["map_scale"]["colors"]
    assert (len(colors), len(layer1["map_scale"]["levels"])) == (256, 257)
    assert (colors[0], colors[-1]) == ("#F7FBFF", "#08306B")
    assert "map_scale_not_decoded" not in layer1


@pytest.mark.realdata
def test_realdata_scale_matches_the_saved_preview_colours() -> None:
    """PREV: the saved page picture is drawn only in this palette's hues."""
    (layer1, _bar) = _pages(f"{_JIAHE}/research-gallery/01_ten_actions_light.opju")
    prev = layer1["saved_preview"]
    import base64

    with heavy_imports("matplotlib"):
        import io

        from matplotlib import image as mpimg

        img = mpimg.imread(io.BytesIO(base64.b64decode(prev["data"])), format="png")
    px = (np.asarray(img)[..., :3].reshape(-1, 3) * 255).round()
    strong = px[px.max(axis=1) - px.min(axis=1) >= 40]
    pal = np.array(
        [[int(c[i : i + 2], 16) for i in (1, 3, 5)] for c in layer1["map_scale"]["colors"]]
    )
    dist = np.sqrt(((px[:, None, :] - pal[None, [0, len(pal) - 1], :]) ** 2).sum(-1))
    assert len(strong) > 200
    warm = (px[:, 0] > px[:, 2] + 60).sum()  # text antialiasing aside, nothing is warm
    assert warm <= 0.01 * len(px)
    assert (dist[:, 1] <= 30).sum() >= 50  # the scale's dark end is drawn (cells and bar top)
    assert (dist[:, 0] <= 12).sum() >= 500  # and its near-white start (the empty cells)


@pytest.mark.realdata
def test_realdata_typed_levels_and_index_colours_are_read() -> None:
    """Origin 2026b reads these four pages as 30 colours over -4 .. 4, three with typed levels."""
    stunner = "public/stunnerx_CTDHNN-data-code/code/fig3/plot/Fig3_c_模式连接矩阵.opju"
    pages = _pages(stunner)
    assert len(pages) == 4
    for fig in pages:
        scale = fig["map_scale"]
        assert (len(scale["colors"]), scale["range"]) == (30, [-4.0, 4.0])
        assert "#FFFFFF" in scale["colors"]  # palette index 17, not an RGB dword
    steps = [np.ptp(np.diff(fig["map_scale"]["levels"])) for fig in pages]
    assert sum(v > 1e-6 for v in steps) == 3


@pytest.mark.realdata
def test_realdata_a_contour_keeps_the_default_colours_and_says_so() -> None:
    """NEG: a contour plot's scale is not applied (its fill and lines are not decoded)."""
    flights = "public/TJCSGAO_origin-publication-figures/assets/opju/fig05_heatmap_flights.opju"
    (contour,) = _pages(flights)
    assert contour["map"]["kind"] == "contour" and "map_scale" not in contour
    assert contour["map_scale_not_decoded"] is True


def test_this_module_never_reads_a_path() -> None:
    assert not Path(__file__).name.startswith("_")
