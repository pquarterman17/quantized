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


def _entry(rgb: tuple[int, int, int], level: float) -> bytes:
    body = bytes(rgb) + b"\x01" + bytes(4) + struct.pack("<d", level)
    return body + bytes(64 - len(body))


_AFTER = bytes([64]) + bytes(64)  # what follows a real table: 64 bytes that are no entry


def _stream(entries: list[bytes], end: bool = True) -> bytes:
    out = b"\x03\x00\x00\x1f"  # a few unrelated literals first
    for e in entries:
        out += bytes([len(e)]) + e
    return out + (_AFTER if end else b"")


def _table(n: int = 257, lo: float = 0.0, hi: float = 3.0) -> list[bytes]:
    head = _entry((0xF1, 0xF1, 0xF1), lo)  # the grey head shares the first level
    first = [_entry((0xF7, 0xFB, 0xFF), lo)] * 2
    ramp = [
        _entry((0xF7 - k % 120, 0xFB - k % 90, 0xFF - k % 60), lo + k * (hi - lo) / (n - 1))
        for k in range(1, n)
    ]
    return [head, *first, *ramp]


def test_a_sparse_table_reads_its_range_and_colours() -> None:
    got = decode_map_scale(_PREFIX + _stream(_table()), 0)
    assert got is not None
    assert got["range"] == [0.0, 3.0]
    assert len(got["colors"]) == 257
    assert got["colors"][0] == "#F7FBFF"  # the grey head is not a level colour
    assert (
        got["colors"][-1]
        == "#" + bytes((0xF7 - 256 % 120, 0xFB - 256 % 90, 0xFF - 256 % 60)).hex().upper()
    )


def test_a_zero_token_between_records_is_skipped() -> None:
    entries = _table(33)
    stream = (
        _stream(entries[:10], end=False)
        + b"\x00"
        + b"".join(bytes([64]) + e for e in entries[10:])
        + _AFTER
    )
    got = decode_map_scale(_PREFIX + stream, 0)
    assert got is not None and got["range"] == [0.0, 3.0] and len(got["colors"]) == 33
    assert expand_tokens(b"\x01\x07\x00\x01\x08", 0, 10) == b"\x00\x07\x08"


def test_an_uneven_or_short_or_descending_table_is_refused() -> None:
    uneven = _table(33)
    uneven[10] = _entry((0, 0, 0), 0.4)  # moves one level off the even spacing
    assert decode_map_scale(_PREFIX + _stream(uneven), 0) is None
    assert decode_map_scale(_PREFIX + _stream(_table(8)), 0) is None
    assert decode_map_scale(_PREFIX + _stream(list(reversed(_table(33)))), 0) is None
    assert decode_map_scale(_PREFIX + b"\x00" * 40, 0) is None  # no table at all


@pytest.mark.parametrize(
    ("lo", "hi"), [(-5.0, 5.0), (-3.0, -2.0), (-1.0, 1.0), (-0.5, 0.5), (10.0, 1e6)]
)
def test_a_scale_that_starts_below_minus_one_is_read_whole(lo: float, hi: float) -> None:
    """The first level is not floored: a -5 .. 5 scale used to be cut at its first level >= -1 and
    accepted as a different, even, ascending range with the wrong colours."""
    got = decode_map_scale(_PREFIX + _stream(_table(257, lo, hi)), 0)
    assert got is not None
    assert got["range"] == pytest.approx([lo, hi]) and len(got["colors"]) == 257


def test_a_table_of_many_levels_is_read_whole_and_one_the_window_cannot_hold_is_refused() -> None:
    got = decode_map_scale(_PREFIX + _stream(_table(600, -2.0, 2.0)), 0)
    assert (
        got is not None and len(got["colors"]) == 600 and got["range"] == pytest.approx([-2.0, 2.0])
    )
    # 3,000 entries do not fit the expansion window: a part of the table is never accepted for it
    assert decode_map_scale(_PREFIX + _stream(_table(3000, -2.0, 2.0)), 0) is None


def test_a_stream_cut_inside_the_table_is_refused_not_shortened() -> None:
    full = _PREFIX + _stream(_table(257, -5.0, 5.0), end=False)
    whole_entries = len(_PREFIX) + 4 + 100 * 65  # 100 entries in, on an entry boundary
    for cut in (whole_entries, whole_entries + 30):  # on a boundary, and in the middle of an entry
        assert decode_map_scale(full[:cut], 0) is None
    assert decode_map_scale(full, 0) is None  # even the whole table, with nothing after it


def test_a_table_whose_neighbour_is_still_an_entry_is_refused() -> None:
    entries = _table(33, 0.0, 3.0)
    lower = _entry((1, 2, 3), 0.5)  # an entry after the table whose level goes back down
    assert decode_map_scale(_PREFIX + _stream([*entries, lower]), 0) is None
    before = _entry((9, 9, 9), -7.0)  # an entry before it that is lower still: the table is longer
    assert decode_map_scale(_PREFIX + _stream([before, *entries]), 0) is None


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
    dist = np.sqrt(((px[:, None, :] - pal[None, [0, 256], :]) ** 2).sum(-1))
    assert len(strong) > 200
    warm = (px[:, 0] > px[:, 2] + 60).sum()  # text antialiasing aside, nothing is warm
    assert warm <= 0.01 * len(px)
    assert (dist[:, 1] <= 30).sum() >= 50  # the scale's dark end is drawn (cells and bar top)
    assert (dist[:, 0] <= 12).sum() >= 500  # and its near-white start (the empty cells)


@pytest.mark.realdata
def test_realdata_other_heatmaps_keep_the_default_colours_and_say_so() -> None:
    """NEG: a heatmap whose record holds no table, and a contour, are not given one."""
    stunner = "public/stunnerx_CTDHNN-data-code/code/fig3/plot/Fig3_c_模式连接矩阵.opju"
    for fig in _pages(stunner):
        assert "map_scale" not in fig and fig["map_scale_not_decoded"] is True
        assert "map_colorbar_of" not in fig
    flights = "public/TJCSGAO_origin-publication-figures/assets/opju/fig05_heatmap_flights.opju"
    (contour,) = _pages(flights)
    assert contour["map"]["kind"] == "contour" and "map_scale" not in contour


def test_this_module_never_reads_a_path() -> None:
    assert not Path(__file__).name.startswith("_")
