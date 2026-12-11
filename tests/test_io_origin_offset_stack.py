"""Offset-stacked layers are drawn when every plot's own offset was read (F-908).

An ``OffsetSta`` page is Origin's "Stack Lines" template: plain line plots, each shifted by its
own Y offset (F-450). ``apply_layer_kinds`` used to leave every such layer out
(``layer_kind_not_decoded``); it now keeps one whose curves all carry the transient
``offsetAligned`` proof, and strips the proof from every figure. Synthetic shapes here; the
``realdata`` anchor replays the corpus pages against Origin 2026b COM (2026-12-10).
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_layer_kind import LAYER_KIND_NOT_DECODED, apply_layer_kinds
from quantized.io.origin_project.opju_offset_proof import (
    OFFSET_ALIGNED,
    offset_block_aligned,
    offset_proof_fields,
    strip_offset_proof,
)
from test_io_origin_opju_numeric_columns import _MAGIC, _graph_page


def _record(*, style: int = 0xC8, scalers: float = 1.0, offset: float = 0.0) -> bytes:
    buf = bytearray(519)
    buf[76] = style
    for off in (442, 450, 466, 474):
        struct.pack_into("<d", buf, off, scalers)
    struct.pack_into("<d", buf, 458, offset)
    return bytes(buf)


def test_aligned_block_is_proven_even_for_a_zero_offset() -> None:
    assert offset_block_aligned(_record(offset=0.0))
    assert offset_block_aligned(_record(style=0xCA, offset=0.04))
    assert offset_proof_fields(_record()) == {OFFSET_ALIGNED: True}


def test_unaligned_or_other_kind_block_is_not_proven() -> None:
    assert not offset_block_aligned(_record(scalers=2.0))  # another layout: junk scalers
    assert not offset_block_aligned(_record(style=0xCB))  # a column plot
    assert not offset_block_aligned(_record(offset=float("nan")))
    assert not offset_block_aligned(_record()[:300])  # a short record
    assert offset_proof_fields(_record(scalers=0.0)) == {}


def test_strip_removes_only_the_tag() -> None:
    fig = {"name": "G", "curves": [{"y": "B", OFFSET_ALIGNED: True, "yOffset": 0.5}]}
    assert strip_offset_proof([fig]) == [{"name": "G", "curves": [{"y": "B", "yOffset": 0.5}]}]
    assert OFFSET_ALIGNED in fig["curves"][0]  # the input is untouched


def _curve(y: str, **kw: object) -> dict[str, object]:
    return {"book": "B", "x": "A", "y": y, "style": "line", OFFSET_ALIGNED: True, **kw}


def _apply(fig: dict[str, object]) -> dict[str, object]:
    b = _MAGIC + _graph_page("Graph1", "OffsetSta")
    return apply_layer_kinds([{"name": "Graph1", **fig}], b)[0]


def test_stack_with_every_offset_read_is_kept_and_the_proof_stripped() -> None:
    out = _apply({"curves": [_curve("B"), _curve("C", yOffset=0.02), _curve("D", yOffset=0.04)]})
    assert [c["y"] for c in out["curves"]] == ["B", "C", "D"]  # type: ignore[attr-defined]
    assert not any(OFFSET_ALIGNED in c for c in out["curves"])  # type: ignore[attr-defined]
    assert "curve_sheet_omitted" not in out


@pytest.mark.parametrize(
    "fig",
    [
        {"curves": [_curve("B"), {k: v for k, v in _curve("C").items() if k != OFFSET_ALIGNED}]},
        {"curves": [_curve("B"), _curve("C", plotType="area")]},
        {"curves": [_curve("B"), _curve("C", xRows=True)]},
        {"curves": [_curve("B"), _curve("C")], "y_log": True},
    ],
    ids=["unread-offset", "other-plot-kind", "row-numbers", "log-axis"],
)
def test_any_unproven_curve_leaves_the_whole_layer_out(fig: dict[str, object]) -> None:
    out = _apply(fig)
    assert out["curves"] == []
    assert {o["reason"] for o in out["curve_sheet_omitted"]} == {LAYER_KIND_NOT_DECODED}  # type: ignore[attr-defined]
    assert len(out["curve_sheet_omitted"]) == 2  # type: ignore[arg-type]


def test_the_proof_never_reaches_a_figure_of_another_kind() -> None:
    b = _MAGIC + _graph_page("Graph1", "Line")
    out = apply_layer_kinds([{"name": "Graph1", "curves": [_curve("B")]}], b)
    assert OFFSET_ALIGNED not in out[0]["curves"][0]


# ── realdata anchors: Origin 2026b COM read-back, 2026-12-10 ─────────────────────────────────

_CLEANED = "public/ericmuckley_intelligent-characterization/data/cleaned_data.opju"
_IAST = (
    "public/GYJ-gif_isotope-adsorption-auto/assets/auto-workflow/Origin_Auto_Template/"
    "templates/template.opju"
)


def _figures(rel: str) -> list[dict[str, object]]:
    from quantized.routes.parsers import _import_with_books

    path = origin_corpus_dir() / rel
    if not has_project(path):
        pytest.skip("Origin corpus absent")
    payload, _ = _import_with_books(path)
    return list(payload["figures"])


@pytest.mark.realdata
def test_realdata_cleaned_data_stacks_draw_with_comchecked_offsets() -> None:
    """Graph2/3/5: Stack/Offset 2, constant 0.02; COM read every plot's own offset equal to its
    record (252 curves, 0 different). The shown curves step by 0.02 per slot; hidden ones leave
    their slot empty."""
    pages = [f for f in _figures(_CLEANED) if f["name"] in ("Graph2", "Graph3", "Graph5")]
    assert len(pages) == 6  # three pages, two layers each
    for f in pages:
        curves = f["curves"]
        assert len(curves) >= 39  # type: ignore[arg-type]
        assert all(OFFSET_ALIGNED not in c for c in curves)  # type: ignore[attr-defined]
        steps = [round(c.get("yOffset", 0.0) / 0.02) for c in curves]  # type: ignore[attr-defined]
        assert steps == sorted(steps) and steps[0] == 0 and steps[-1] > 0
        notes = {n["reason"] for n in f.get("curve_sheet_omitted") or []}  # type: ignore[attr-defined]
        assert LAYER_KIND_NOT_DECODED not in notes


@pytest.mark.realdata
def test_realdata_template_page_with_no_stack_draws_plain() -> None:
    """IAST names the OffsetSta template but is Stack/Offset 0: two plain plots, no shift (COM)."""
    (fig,) = [f for f in _figures(_IAST) if f["name"] == "IAST"]
    assert [c["y"] for c in fig["curves"]] == ["F", "M"]  # type: ignore[attr-defined]
    assert not any(c.get("yOffset") for c in fig["curves"])  # type: ignore[attr-defined]
