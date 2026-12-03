"""A single figure that is an Origin page (``calc.figure_origin_page``): Origin's sizes at any size.

Measured in the SVG: marker diameter, line width and the text sizes as a share of the page width
are Origin's at 4, 6 and 12 inches; what the user typed stays as typed; a figure without
``origin_page`` is drawn exactly as before.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
import pytest

from quantized.calc.figure import render_figure

PAGE_IN = 11.41
X = np.linspace(0.0, 10.0, 30)
SERIES = [("a", np.sin(X)), ("b", np.cos(X))]
STYLES: list[dict[str, Any] | None] = [
    {"color": "#000000", "width": 1.5, "origin_sized": ["width"]},
    {
        "color": "#ff0000",
        "width": 0,
        "marker": True,
        "marker_size": 7,
        "origin_sized": ["marker_size"],
    },
]
PAGE = {"ref_width_in": PAGE_IN, "text": {"x_title": 18, "y_title": 18, "legend": 14}}
_LINE = r'clip-path="url\(#[^)]+\)" style="fill: none;[^"]*stroke-width: ([\d.]+)'


def _svg(width_in: float, page: dict[str, Any] | None = PAGE, **kw: Any) -> str:
    kw.setdefault("series_styles", STYLES)
    out = render_figure(
        X,
        SERIES,
        fmt="svg",
        x_label="Time (hour)",
        y_label="Temperature (K)",
        width_in=width_in,
        height_in=width_in * 0.75,
        origin_page=page,
        **kw,
    )
    assert isinstance(out, bytes)
    return out.decode("utf-8")


def _shares(svg: str) -> dict[str, float]:
    m = re.search(r'viewBox="0 0 ([\d.]+)', svg)
    assert m
    w = float(m.group(1))
    # the data marker is the def path with curves (ticks are straight lines)
    d = next(p for p in re.findall(r'<path id="m[0-9a-f]+" d="([^"]+)"', svg) if "C" in p)
    nums = [float(v) for v in re.findall(r"-?\d+\.?\d*", d)]
    marker = max(max(nums[0::2]) - min(nums[0::2]), max(nums[1::2]) - min(nums[1::2]))
    line = max(float(v) for v in re.findall(_LINE, svg))
    sizes = {t: float(s) for s, t in re.findall(r"font-size: ([\d.]+)px[^>]*>([^<]*)</text>", svg)}
    return {"marker": marker / w, "line": line / w, "xtitle": sizes["Time (hour)"] / w}


@pytest.mark.parametrize("width", [4.0, 6.0, 12.0])
def test_sizes_are_origins_share_of_the_page_at_any_width(width: float) -> None:
    s = _shares(_svg(width))
    page_pt = PAGE_IN * 72
    assert s["marker"] == pytest.approx(7 / page_pt, rel=0.03)
    assert s["line"] == pytest.approx(1.5 / page_pt, rel=0.03)
    assert s["xtitle"] == pytest.approx(18 / page_pt, rel=0.01)


def _undated(text: str) -> str:
    return re.sub(r"[pm][0-9a-f]{10}|<dc:date>[^<]*</dc:date>", "", text)


def test_a_figure_that_is_not_origins_is_drawn_as_before() -> None:
    plain: list[dict[str, Any] | None] = [
        {k: v for k, v in s.items() if k != "origin_sized"} for s in STYLES if s
    ]
    base = render_figure(
        X,
        SERIES,
        fmt="svg",
        x_label="Time (hour)",
        y_label="Temperature (K)",
        width_in=6.0,
        height_in=4.5,
        series_styles=plain,
    )
    assert isinstance(base, bytes)
    assert _undated(_svg(6.0, None, series_styles=plain)) == _undated(base.decode())
    # `origin_sized` without `origin_page` scales nothing
    assert _shares(_svg(6.0, None))["marker"] == pytest.approx(7 / (6 * 72), rel=0.03)


def test_typed_text_stays_as_typed() -> None:
    s = _shares(_svg(6.0, overrides={"font_size": 20, "label_size": 20}))
    assert s["xtitle"] * 6 * 72 == pytest.approx(20, rel=0.01)
    # the marker is still Origin's
    assert s["marker"] == pytest.approx(7 / (PAGE_IN * 72), rel=0.03)


def test_malformed_page_refused() -> None:
    with pytest.raises(ValueError):
        _svg(6.0, {"ref_width_in": -1})
