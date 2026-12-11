"""The statistics box of an Origin normal Q-Q page (F-900 to F-903, ``opju_qq_stats``).

Synthetic: the 161-byte ``ParamTable`` record packed the way the file stores it (shown, hidden,
wrong length, twice) and a derived sheet whose five rows are, or are not, the stage's numbers.
``realdata``: the Origin 2026b ``qq`` and ``qq_pareto_looks`` specimens through the real import,
the box hidden over COM, and five other one-property specimens as negative controls.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from origin_packing import pack_object
from quantized.calc.figure_qq_stats import ad_p_value, anderson_darling_a2
from quantized.io.origin_project.opju_qq_stats import (
    _LENGTH,
    _NAME,
    _NAME_AT,
    _SHOW_AT,
    box_is_shown,
    qq_stats_rows,
)
from test_io_origin_opju_stat_plots import _figures

SAMPLE = np.array([10.7, 9.9, 8.9, 5.4, 10.0, 11.8, 12.0, 8.9, 14.4, 13.8, 9.5, 9.6])


def _record(show: int = 0x01, length: int = _LENGTH) -> bytes:
    body = bytearray(length)
    body[0:3] = b"\x00\x00\x23"
    body[_SHOW_AT] = show
    body[_NAME_AT : _NAME_AT + len(_NAME)] = _NAME
    return bytes(body)


def _file(*records: bytes) -> tuple[bytes, tuple[int, int]]:
    raw = b"\x07\x07" * 8
    for r in records:
        raw += pack_object(r)[0] + b"\x01\x02\x03"
    return raw, (0, len(raw))


def _sheet(sample: np.ndarray = SAMPLE) -> tuple[dict[str, Any], np.ndarray]:
    n = sample.size
    a2 = anderson_darling_a2(sample)
    stats = [sample.mean(), sample.std(ddof=1), float(n), a2, ad_p_value(a2, n)]
    values = np.full((7, 2), np.nan)
    values[2:7, 1] = stats
    meta = {
        "origin_column_names": ["B", "F"],
        "origin_text_columns": {"E": ["Input Data", "Distribution", "Mean", "SD", "N", "AD", "P"]},
    }
    return meta, values


def _rows(raw: bytes, span: tuple[int, int], meta: Any, values: Any, sample: Any = SAMPLE) -> Any:
    return qq_stats_rows(raw, span, meta, values, sample)


def test_a_shown_box_with_reproduced_rows_maps_all_five() -> None:
    raw, span = _file(_record())
    meta, values = _sheet()
    assert _rows(raw, span, meta, values) == ["mean", "sd", "n", "ad", "p"]


@pytest.mark.parametrize(
    "records",
    [
        (_record(0x11),),  # hidden
        (_record(0x00),),  # a byte value nobody proved
        (_record(), _record()),  # two boxes
        (_record(length=160),),  # another record
        (),  # no box at all
    ],
)
def test_a_box_that_is_not_proven_shown_maps_nothing(records: tuple[bytes, ...]) -> None:
    raw, span = _file(*records)
    assert not box_is_shown(raw, span)
    meta, values = _sheet()
    assert _rows(raw, span, meta, values) == []


@pytest.mark.parametrize("row", range(5))
def test_a_row_the_stage_would_print_differently_maps_nothing(row: int) -> None:
    raw, span = _file(_record())
    meta, values = _sheet()
    values[2 + row, 1] *= 1.01
    assert _rows(raw, span, meta, values) == []


def test_other_labels_or_a_missing_value_column_map_nothing() -> None:
    raw, span = _file(_record())
    meta, values = _sheet()
    meta["origin_text_columns"]["E"][3] = "Std"
    assert _rows(raw, span, meta, values) == []
    meta, values = _sheet()
    meta["origin_column_names"] = ["B", "G"]
    assert _rows(raw, span, meta, values) == []


def test_a_sample_too_small_for_the_p_value_maps_nothing() -> None:
    raw, span = _file(_record())
    small = SAMPLE[:5]
    meta, values = _sheet(small)
    assert _rows(raw, span, meta, values, small) == []


def _specimen(rel: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w35")
    path = root / rel / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{rel} specimen not present")
    return path


def _qq(rel: str) -> dict[str, Any]:
    (fig,) = [f for f in _figures(_specimen(rel)) if f.get("qq")]
    return dict(fig["qq"])


@pytest.mark.realdata
def test_realdata_the_shown_box_maps_and_the_hidden_one_does_not() -> None:
    assert _qq("qq/stats_shown")["stats"] == ["mean", "sd", "n", "ad", "p"]
    assert _qq("qq/default")["stats"] == ["mean", "sd", "n", "ad", "p"]
    assert "stats" not in _qq("qq/stats_hidden")


@pytest.mark.realdata
@pytest.mark.parametrize(
    "variant", ["sym_red", "ref_green", "band_blue", "ref_dash", "legend_text", "tick_font"]
)
def test_realdata_other_one_property_specimens_keep_the_box(variant: str) -> None:
    """Negative controls of F-901: no other setting moves the show byte."""
    assert _qq(f"qq_pareto_looks/qq_looks/{variant}")["stats"] == ["mean", "sd", "n", "ad", "p"]
