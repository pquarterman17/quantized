"""An Origin layer's automatic axis title is its first curve's column (F-500)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles, auto_code

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "auto_axis_title.json").read_text("utf-8")
)


def _book() -> DataStruct:
    spec = FIXTURE["book"]
    cols = spec["columns"]
    labels = tuple(c["rawLabel"] if c["rawLabel"] != c["short"] else c["short"] for c in cols)
    seen: list[str] = []
    deduped = []
    for name in labels:  # DataStruct's own dedupe: "Stress", "Stress (2)"
        deduped.append(name if name not in seen else f"{name} (2)")
        seen.append(name)
    x = spec["xColumn"]
    return DataStruct(
        time=np.array([0.0, 1.0]),
        values=np.zeros((2, len(cols))),
        labels=tuple(deduped),
        units=tuple(c["unit"] for c in cols),
        metadata={
            "origin_book": spec["name"],
            "x_column_name": x["short"],
            "x_column_long": x["long"],
            "x_column_unit": x["unit"],
            "origin_column_names": [c["short"] for c in cols],
            "origin_column_labels": list(labels),
            "column_comments": {c["short"]: c["comment"] for c in cols if c["comment"]},
        },
    )


def _fig(case: dict[str, Any]) -> dict[str, Any]:
    curves = [{"book": "Book1", **c} for c in case["curves"]]
    return {
        "name": "G",
        "layer": 1,
        "curves": curves,
        "n_curves": len(curves),
        "x_title": case["title"] if case["axis"] == "x" else "",
        "y_title": case["title"] if case["axis"] == "y" else "",
    }


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: f"{c['title']}-{c['curves']}")
def test_the_wire_cases(case: dict[str, Any]) -> None:
    axis = case["axis"]
    [out] = apply_auto_titles([_fig(case)], [_book()])
    assert out[f"{axis}_title"] == case["expect"]
    assert bool(out.get(f"{axis}_title_auto")) is case["auto"]


def test_a_left_out_curve_stops_the_guess() -> None:
    # Origin's first plot may be the one the import left out: never name the axis after the next
    fig = _fig({"title": "%(?Y)", "curves": [{"y": "B"}], "axis": "y"})
    fig["curve_sheet_omitted"] = [{"book": "Book1", "x": "A", "y": "A", "reason": "y_is_x_column"}]
    assert apply_auto_titles([fig], [_book()])[0]["y_title"] == ""
    fig = _fig({"title": "%(?Y)", "curves": [{"y": "B"}], "axis": "y"})
    fig["n_curves"] = 2
    assert apply_auto_titles([fig], [_book()])[0]["y_title"] == ""


def test_a_row_number_x_is_named_for_what_it_is() -> None:
    fig = _fig({"title": "%(?X)", "curves": [{"y": "B", "xRows": True}], "axis": "x"})
    out = apply_auto_titles([fig], [_book()])[0]
    assert (out["x_title"], out["x_title_auto"]) == ("Row Numbers", True)


def test_only_the_titles_of_their_own_axis_resolve() -> None:
    fig = _fig({"title": "%(?X)", "curves": [{"y": "B"}], "axis": "x"})
    fig["y_title"] = "%(?X)"  # an X code on a Y axis is not Origin's auto title
    assert apply_auto_titles([fig], [_book()])[0]["y_title"] == "%(?X)"


def test_other_figures_pass_through_unchanged() -> None:
    fig = _fig({"title": "Field", "curves": [{"y": "B"}], "axis": "y"})
    assert apply_auto_titles([fig], [_book()])[0] is fig


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("%(?Y)", ("Y", "")),
        (" %(?X) ", ("X", "")),
        ("%(?Y, @lc)", ("Y", "LC")),
        ("%(?Y,@LL)", ("Y", "LL")),
        ("%(?Y) (V)", None),
        ("%(1)", None),
        ("", None),
    ],
)
def test_auto_code(text: str, code: tuple[str, str] | None) -> None:
    assert auto_code(text) == code
