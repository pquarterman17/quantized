"""A single figure that is an Origin page (``calc.figure_origin_page``).

Measured in the SVG: marker diameter and line width as a share of the page width are Origin's at
4, 6 and 12 inches; TEXT is fixed (owner 2026-12-15, ``calc.figure_origin_text``): the preset's
tick size times the text's ratio to Origin's tick size, the same points at every width; what the
user typed stays as typed; a figure without ``origin_page`` is drawn exactly as before.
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
    marks = re.findall(r'<path id="m[0-9a-f]+" d="([^"]+)" style="([^"]*)"', svg)
    d, style = next(m for m in marks if "C" in m[0])
    edge = re.search(r"stroke-width: ([\d.]+)", style)
    nums = [float(v) for v in re.findall(r"-?\d+\.?\d*", d)]
    marker = max(max(nums[0::2]) - min(nums[0::2]), max(nums[1::2]) - min(nums[1::2]))
    line = max(float(v) for v in re.findall(_LINE, svg))
    sizes = {t: float(s) for s, t in re.findall(r"font-size: ([\d.]+)px[^>]*>([^<]*)</text>", svg)}
    # the drawn width of a symbol is its path and the edge stroked round it (F-1530)
    outer = marker + (float(edge.group(1)) if edge else 1.0)
    return {
        "glyph": marker / w,
        "marker": outer / w,
        "line": line / w,
        "xtitle": sizes["Time (hour)"],
        "page_pt": w,
    }


@pytest.mark.parametrize("width", [4.0, 6.0, 12.0])
def test_sizes_are_origins_share_of_the_page_at_any_width(width: float) -> None:
    s = _shares(_svg(width))
    page_pt = PAGE_IN * 72
    assert s["marker"] == pytest.approx(7 / page_pt, rel=0.03)
    assert s["line"] == pytest.approx(1.5 / page_pt, rel=0.03)
    # fixed: a title of 18 pt with ticks decoded at 0.9 of it is 1 / 0.9 of the preset's 10 pt ticks
    assert s["xtitle"] == pytest.approx(10 / 0.9, rel=0.01)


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
    assert _shares(_svg(6.0, None))["glyph"] == pytest.approx(7 / (6 * 72), rel=0.03)


def test_typed_text_stays_as_typed() -> None:
    s = _shares(_svg(6.0, overrides={"font_size": 20, "label_size": 20}))
    assert s["xtitle"] == pytest.approx(20, rel=0.01)
    # the marker is still Origin's
    assert s["marker"] == pytest.approx(7 / (PAGE_IN * 72), rel=0.03)


def test_malformed_page_refused() -> None:
    with pytest.raises(ValueError):
        _svg(6.0, {"ref_width_in": -1})


def _prepared(frame: Any, ov: dict[str, Any] | None = None) -> dict[str, Any]:
    from quantized.calc.figure_origin_page import parse_origin_figure, prepare
    from quantized.calc.figure_styles import figure_style

    og = parse_origin_figure({**PAGE, "frame": frame})
    assert og
    return prepare(og, figure_style("default"), ov or {}, STYLES, 6.0).ov


def test_the_axes_stand_where_origins_frame_stood() -> None:
    m = _prepared([0.2, 0.1, 0.9, 0.8])["margins"]
    assert m == pytest.approx({"left": 0.2, "right": 0.1, "top": 0.1, "bottom": 0.2})


def test_a_frame_outside_the_page_or_a_typed_margin_is_not_used() -> None:
    assert "margins" not in _prepared([0.2, 0.1, 1.4, 0.8])
    assert "margins" not in _prepared([0.5, 0.1, 0.4, 0.8])
    assert _prepared([0.2, 0.1, 0.9, 0.8], {"margins": {"left": 0.3}})["margins"] == {"left": 0.3}


def test_a_legend_wider_than_its_frame_shrinks_inside_it() -> None:
    long_series = [("a very long legend entry " * 3, np.sin(X)), ("another one " * 9, np.cos(X))]
    page = {**PAGE, "frame": [0.2, 0.1, 0.9, 0.8]}
    svg = render_figure(
        X, long_series, fmt="svg", width_in=6.0, height_in=4.5, origin_page=page,
        series_styles=STYLES, overrides={"legend": {"show": True, "loc": "upper left"}},
    )
    assert isinstance(svg, bytes)
    sizes = [float(s) for s in re.findall(r"font-size: ([\d.]+)px[^>]*>a very long", svg.decode())]
    assert sizes and sizes[0] < 10 * 14 / 16.2  # smaller than the legend's fixed size


def test_a_page_that_states_only_a_right_title_still_sizes_its_ticks() -> None:
    from quantized.calc import figure_page_scale as fps

    assert fps.tick_pt({"y2_title": 22}) == 22 * fps.TICK_RATIO  # no decoded tick size (F-871)


def test_notes_are_fixed_only_when_they_are_origins() -> None:
    notes = [
        {"x": 1.0, "y": 0.0, "text": "AAAA", "size": 12, "origin_pt": True},
        {"x": 2.0, "y": 0.0, "text": "BBBB"},
        {"x": 3.0, "y": 0.0, "text": "CCCC", "size": 12},
    ]
    svg = _svg(6.0, overrides={"annotations": notes})
    sizes = {t: float(s) for s, t in re.findall(r"font-size: ([\d.]+)px[^>]*>([^<]*)</text>", svg)}
    # Origin's: fixed, 12 pt beside 16.2 pt ticks
    assert sizes["AAAA"] == pytest.approx(10 * 12 / 16.2, rel=0.01)
    assert sizes["BBBB"] == pytest.approx(10.0, rel=0.01)  # no size: the preset's note size
    assert sizes["CCCC"] == pytest.approx(12.0, rel=0.01)  # typed: as typed


def test_a_title_beyond_the_page_edge_pulls_the_tick_labels_in() -> None:
    page = {**PAGE, "text": {"x_title": 40, "y_title": 40}, "frame": [0.05, 0.1, 0.95, 0.8]}
    big = _shares(_svg(6.0, page, series_styles=STYLES))
    assert big["xtitle"] == pytest.approx(10 / 0.9, rel=0.02)
    svg = _svg(6.0, page)
    found = re.findall(r"font-size: ([\d.]+)px[^>]*>([^<]*)</text>", svg)
    ticks = [float(s) for s, t in found if t in ("0", "5", "10")]
    assert ticks and max(ticks) < 10  # smaller than the preset's size they started at


# ---- F-1421: the legend keeps its ratio to the ticks when the ticks shrink to fit the page

_SOP_PAGE = {
    "ref_width_in": 6.89,
    "ref_frac": 1,
    "text": {"legend": 6, "x_title": 6, "tick": 6},
    "frame": [0.3203, 0.0132, 0.6630, 0.8436],  # SOP_meas Graph73: a wide, short page
}


def _wide_short(page: dict[str, Any], width: float = 6.89) -> dict[str, float]:
    svg = render_figure(
        X, SERIES + [("c", X / 10.0)], fmt="svg", x_label="State of charge (%)", y_label="",
        width_in=width, height_in=width * 1.9 / 6.89, origin_page=page, series_styles=STYLES,
        overrides={"legend": {"show": True, "loc": "upper left"}},
    )
    assert isinstance(svg, bytes)
    found = re.findall(r"font-size: ([\d.]+)px[^>]*>([^<]*)</text>", svg.decode())
    return {t: float(s) for s, t in found}


def test_a_legend_shrinks_with_the_ticks_a_short_page_cannot_hold() -> None:
    sizes = _wide_short(_SOP_PAGE)
    tick = sizes["0"]
    assert tick < 10  # the page cannot hold 10 pt ticks under a 6 pt axis title
    # Origin draws legend and ticks at the same 6 pt: the ratio is kept, not the legend at 10 pt
    assert sizes["a"] == pytest.approx(tick, rel=0.02)


def test_a_legend_is_at_its_fixed_size_where_the_ticks_are_not_shrunk() -> None:
    page = {**_SOP_PAGE, "frame": [0.2, 0.1, 0.9, 0.7]}
    sizes = _wide_short(page, 6.89)
    assert sizes["0"] == pytest.approx(10.0, rel=0.01)  # nothing shrank
    assert sizes["a"] == pytest.approx(10.0, rel=0.05)  # fixed: the preset's size at ratio 1
