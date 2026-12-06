"""The page template is a 10-byte field at offset 67 from the START of the window name (F-810).

A page header's sparse record carries the name of the template the graph was made from at record
offset ``67 - len(window name)`` after the name: 54 for a name of 13 characters, 61 for
"Graph1". The first reader scanned a fixed 55 to 80, so it never saw the template of a page
named longer than 12 characters: six box and violin pages of the public corpus (BoxplotPubMed,
BoxplotCiteseer, fig_seed_robustness, fig_SHAP_stability, Graph80, ZPL_16violins) opened nothing
for it. Five open now; ZPL_16violins, a two-axis page, stays out under its own reason. Synthetic
bytes (invented names) for the shape; the ``realdata`` tests check the field against the corpus
and the pages against Origin's saved previews (viewed, not pixel-compared).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_layer_kind import page_layer_kind
from quantized.io.origin_project.opju_stat_plots import STAT_SECOND_Y_AXIS, apply_stat_kinds
from test_io_origin_figures_opju import _opju_page_header
from test_io_origin_opju_numeric_columns import _MAGIC


def _page_at_name_start(name: str, template: str) -> bytes:
    """A graph page whose record holds ``template`` at ``67 - len(name)``, as Origin writes it."""
    at = 67 - len(name.encode("latin1"))
    t = template.encode("ascii")
    return _opju_page_header(name)[:-1] + bytes([0x80 + at - 3, len(t)]) + t + b"\x00" * 64


@pytest.mark.parametrize("name", ["G", "Graph1", "Graph80", "BoxplotPubMed", "fig_seed_robustness"])
def test_the_template_is_found_whatever_the_name_length(name: str) -> None:
    b = _MAGIC + _page_at_name_start(name, "Polar")
    ((off, found),) = opju_pages(b)
    assert found == name
    assert page_layer_kind(b, off, name) == "polar"


def _box(y: str) -> dict[str, str]:
    return {"book": "Bk", "x": "", "y": y, "plotType": "box"}


@pytest.mark.parametrize(
    ("name", "template", "kind"),
    [
        ("BoxplotPubMed", "BOX", "box"),
        ("fig_seed_robustness", "BOX", "box"),
        ("ZPL_16violins", "ViolinDat", "violin"),
        ("Graph80", "ViolinBox", "violin"),  # a violin with its box overlay, not a box (F-128)
        ("Graph1", "ViolinBox", "violin"),
    ],
)
def test_a_long_named_box_family_page_is_read(name: str, template: str, kind: str) -> None:
    b = _MAGIC + _page_at_name_start(name, template)
    (out,) = apply_stat_kinds([{"name": name, "curves": [_box("B"), _box("C")]}], b)
    assert [c["plotType"] for c in out["curves"]] == [kind, kind]
    assert not out.get("curve_sheet_omitted")


def test_a_template_in_the_wrong_place_is_still_not_read() -> None:
    """Negative control: the same field at the six-character position on a 13-character name sits
    outside the window around ``67 - 13`` (the old fixed offset), so it is not a template."""
    name = "BoxplotPubMed"
    t = b"BOX"
    b = _MAGIC + _opju_page_header(name)[:-1] + bytes([0x80 + 70 - 3, len(t)]) + t + b"\x00" * 64
    ((off, found),) = opju_pages(b)
    (out,) = apply_stat_kinds([{"name": found, "curves": [_box("B")]}], b)
    assert off >= 0 and out["curves"] == []


def _figures(path: Path) -> list[dict[str, Any]]:
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=primary
    )
    return figs


# page -> (project, kind, columns): COM ``DataPlot::GetPlotType()`` 206 on every plot
_PAGES = {
    "BoxplotPubMed": ("TaisePu_FedPB/Results/FedPB.opju", "box", 7),
    "BoxplotCiteseer": ("TaisePu_FedPB/Results/FedPB.opju", "box", 7),
    "fig_seed_robustness": (
        "Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju",
        "box",
        2,
    ),
    "fig_SHAP_stability": (
        "Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju",
        "box",
        4,
    ),
    "Graph80": (
        "Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju",
        "violin",
        2,
    ),
}


@pytest.mark.realdata
@pytest.mark.parametrize("page", sorted(_PAGES))
def test_realdata_the_five_long_named_box_pages_open(corpus_dir: Path, page: str) -> None:
    rel, kind, columns = _PAGES[page]
    path = corpus_dir / "origin" / "public" / rel
    if not path.is_file():
        pytest.skip(f"{rel} not present")
    fig = next(f for f in _figures(path) if f.get("name") == page)
    assert [c["plotType"] for c in fig["curves"]] == [kind] * columns
    assert not [
        n for n in fig.get("curve_sheet_omitted", []) if n["reason"] == "box_kind_not_decoded"
    ]


def test_a_stat_layer_with_a_second_y_axis_stays_out() -> None:
    """ZPL_16violins titles a right-hand axis ("SiV-GeV-SnV DWF"): its plots on it would draw off
    the one Y axis the Stat Stage has, so the page is left out under its own reason (F-810)."""
    b = _MAGIC + _page_at_name_start("ZPL_16violins", "ViolinDat")
    fig = {"name": "ZPL_16violins", "curves": [_box("B"), _box("C")], "y2_title": "SiV DWF"}
    (out,) = apply_stat_kinds([fig], b)
    assert out["curves"] == []
    assert {n["reason"] for n in out["curve_sheet_omitted"]} == {STAT_SECOND_Y_AXIS}
    (kept,) = apply_stat_kinds([{**fig, "y2_title": ""}], b)
    assert [c["plotType"] for c in kept["curves"]] == ["violin", "violin"]
    (hidden,) = apply_stat_kinds([{**fig, "y2_title_hidden": True}], b)
    assert [c["plotType"] for c in hidden["curves"]] == ["violin", "violin"]


@pytest.mark.realdata
def test_realdata_the_two_axis_violin_page_stays_out(corpus_dir: Path) -> None:
    """Origin's saved preview draws NV on the left axis (0.01 to 0.07) and SiV / GeV / SnV on the
    right (0 to 0.9); on the one axis here 11 of its 15 violins were empty."""
    path = (
        corpus_dir
        / "origin/public/howgoods_Diamond-color-centers-python-code/Origin/ZPL_violin.opju"
    )
    if not path.is_file():
        pytest.skip("ZPL_violin not present")
    fig = next(f for f in _figures(path) if f.get("name") == "ZPL_16violins")
    assert fig["curves"] == []
    assert {n["reason"] for n in fig["curve_sheet_omitted"]} == {STAT_SECOND_Y_AXIS}


@pytest.mark.realdata
def test_realdata_the_template_field_sits_at_67_for_nearly_every_page(corpus_dir: Path) -> None:
    """3,108 of 3,113 pages of the public corpus hold their template field (10 bytes before the
    ``2c 01 46 00 00 64`` size block) at 67 from the name's start; the other five are 52 and 55."""
    from collections import Counter

    from quantized.io.origin_project.opju_column_fixed import record_prefix

    root = corpus_dir / "origin" / "public"
    if not root.is_dir():
        pytest.skip("public corpus not present")
    seen: Counter[int] = Counter()
    for path in sorted(root.rglob("*.opju"))[:40]:
        b = path.read_bytes()
        for off, name in opju_pages(b):
            n = len(name.encode("utf-8"))
            p = b.find(name.encode("utf-8"), off, off + 16 + n)
            got = record_prefix(b, p + n, 120, partial=True) if p >= 0 else None
            at = bytes(got[0]).find(b",\x01F\x00\x00d") if got else -1
            if at >= 10:
                seen[at - 10 + n] += 1
    assert seen and seen.most_common(1)[0][0] == 67
    assert seen[67] >= 0.95 * sum(seen.values())
