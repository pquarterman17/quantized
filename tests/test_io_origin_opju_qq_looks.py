"""The colours and dashes of an Origin normal Q-Q page (F-905, ``opju_qq_looks``).

Synthetic: four curve dicts as the import hands them to the fold. ``realdata``: the Origin 2026b
one-property specimens (``qq_pareto_looks/qq_looks``) through the real import.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project.opju_qq_looks import qq_looks
from test_io_origin_opju_stat_plots import _figures

_LOOKS = ("pointColor", "lineColor", "bandColor", "lineDash", "bandDash")


def _curves(
    point: str = "#1A6FDF",
    line: str = "#F14040",
    lower: str = "#000000",
    upper: str = "#000000",
    dash: tuple[str | None, str | None, str | None] = ("shortdash", "shortdash", "shortdash"),
) -> list[dict[str, Any]]:
    def one(color: str, style: str | None) -> dict[str, Any]:
        return {"color": color, **({"lineStyle": style} if style else {})}

    return [
        {"color": point},
        one(line, dash[0]),
        one(lower, dash[1]),
        one(upper, dash[2]),
    ]


def test_a_page_in_origins_defaults_maps_nothing() -> None:
    assert qq_looks(_curves()) == {}


def test_each_changed_colour_maps_and_lower_cases() -> None:
    assert qq_looks(_curves(point="#DC1E1E")) == {"pointColor": "#dc1e1e"}
    assert qq_looks(_curves(line="#1EA03C")) == {"lineColor": "#1ea03c"}
    assert qq_looks(_curves(lower="#1E3CDC", upper="#1E3CDC")) == {"bandColor": "#1e3cdc"}


def test_a_band_coloured_on_one_edge_only_maps_nothing() -> None:
    """The stage has one band colour: colouring both edges would show a colour Origin does not."""
    assert qq_looks(_curves(lower="#1E3CDC")) == {}


def test_dashes_map_when_not_origins_default() -> None:
    assert qq_looks(_curves(dash=("dotted", "shortdash", "shortdash"))) == {"lineDash": "dotted"}
    assert qq_looks(_curves(dash=("shortdash", "solid", "solid"))) == {"bandDash": "solid"}
    assert qq_looks(_curves(dash=("shortdash", "solid", "dashed"))) == {}  # the edges disagree


def test_an_unread_dash_or_colour_maps_nothing() -> None:
    assert qq_looks(_curves(dash=(None, None, None))) == {}
    assert qq_looks(_curves(point="not a colour", line="#12")) == {}
    assert qq_looks(_curves()[:3]) == {}


def _specimen(variant: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w35")
    path = root / "qq_pareto_looks" / "qq_looks" / variant / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{variant} specimen not present")
    return path


def _looks(variant: str) -> dict[str, Any]:
    (fig,) = [f for f in _figures(_specimen(variant)) if f.get("qq")]
    return {k: v for k, v in fig["qq"].items() if k in _LOOKS}


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "expected"),
    [
        ("control", {}),  # every default: nothing mapped
        ("sym_red", {"pointColor": "#dc1e1e"}),  # record 1 bytes 306 to 308
        ("ref_green", {"lineColor": "#1ea03c"}),  # record 2 bytes 362 to 364
        ("band_blue", {}),  # record 3 only moved: the upper band stays black, so no band colour
        ("ref_dash", {"lineDash": "dotted"}),  # record 2 byte 18 = 2
        ("legend_text", {}),  # negative controls: no curve record moves
        ("tick_font", {}),
    ],
)
def test_realdata_one_property_specimens(variant: str, expected: dict[str, Any]) -> None:
    assert _looks(variant) == expected
