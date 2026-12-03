"""Origin's sizes on an exported page (``calc.figure_page_scale``, F-470 to F-479).

The rule: every size that is Origin's (points of ITS page) is drawn times ``f = ref_frac * width /
ref_width``, so the page is Origin's page at any size. Measured in the SVG the export writes, not
read off the picture: marker diameter, line width and the text sizes as a share of the page width
are the same at 4, 6 and 12 inches; a size the user set stays as typed; a page without
``origin_page`` is byte-identical to before.
"""

from __future__ import annotations

import re

import numpy as np
import pytest

from quantized.calc import figure_page_scale as fps
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_styles import figure_style

TRUE_IN = 11.41  # a falcon page: 6846 px at 600 per inch
X = np.linspace(0.0, 10.0, 40)


def _panel(
    styles: list[dict[str, object]] | None = None,
    text: dict[str, float] | None = None,
    overrides: dict[str, object] | None = None,
) -> PagePanel:
    return PagePanel(
        x=X,
        series=[("a", np.sin(X)), ("b", np.cos(X))],
        row=0,
        col=0,
        page_rect=(0.12, 0.08, 0.84, 0.78),
        x_label="Time (hour)",
        y_label="Temperature (K)",
        series_styles=styles
        or [
            {"color": "#000000", "width": 1.5, "origin_sized": ["width"]},
            {
                "color": "#ff0000",
                "width": 0,
                "marker": True,
                "marker_size": 7,
                "origin_sized": ["marker_size"],
            },
        ],
        origin_text=text if text is not None else {"x_title": 18, "y_title": 18},
        overrides=overrides,
    )


def _svg(panel: PagePanel, width_in: float, scale: bool = True) -> str:
    out = render_figure_page(
        [panel],
        rows=1,
        cols=1,
        fmt="svg",
        width_in=width_in,
        height_in=width_in * 0.7,
        label_format="none",
        origin_page={"ref_width_in": TRUE_IN} if scale else None,
    )
    return out.decode("utf-8")


def _page_pt(svg: str) -> float:
    return float(re.search(r'viewBox="0 0 ([\d.]+)', svg).group(1))  # type: ignore[union-attr]


def _data_line_width(svg: str) -> float:
    widths = [
        float(m)
        for m in re.findall(r"stroke: #000000; stroke-width: ([\d.]+); stroke-linecap", svg)
    ]
    return widths[0]


def _font_size(svg: str, text: str) -> float:
    m = re.search(rf"font-size: ([\d.]+)px[^>]*>{re.escape(text)}<", svg)
    assert m, text
    return float(m.group(1))


def _marker_diameter(svg: str) -> float:
    """The circle marker's extent: the def path with curves (the ticks are straight lines)."""
    for m in re.finditer(r'<path id="m[0-9a-f]+" d="([^"]+)"', svg):
        if "C" in m.group(1):
            nums = [float(v) for v in re.findall(r"-?\d+\.?\d*", m.group(1))]
            xs = nums[0::2]
            return max(xs) - min(xs)
    raise AssertionError("no circle marker")


@pytest.mark.parametrize("width_in", [4.0, 6.0, 12.0])
def test_sizes_are_origins_points_times_f_so_shares_of_the_page_are_constant(
    width_in: float,
) -> None:
    svg = _svg(_panel(), width_in)
    f = width_in / TRUE_IN
    assert _page_pt(svg) == pytest.approx(width_in * 72.0, rel=1e-3)
    assert _data_line_width(svg) == pytest.approx(1.5 * f, rel=1e-3)
    assert _marker_diameter(svg) == pytest.approx(7 * f, rel=2e-2)
    assert _font_size(svg, "Time (hour)") == pytest.approx(18 * f, rel=1e-3)
    assert _font_size(svg, "Temperature (K)") == pytest.approx(18 * f, rel=1e-3)
    # Origin's share of its page width: 7 pt marker over 11.41 in x 72 pt
    assert _marker_diameter(svg) / _page_pt(svg) == pytest.approx(7 / (TRUE_IN * 72), rel=2e-2)


def test_a_size_the_user_set_after_the_import_is_drawn_as_typed() -> None:
    edited = _panel(
        [
            {"color": "#000000", "width": 3.0},  # edited: no longer listed as Origin's
            {"color": "#ff0000", "width": 0, "marker": True, "marker_size": 9},
        ]
    )
    svg = _svg(edited, 6.0)
    assert _data_line_width(svg) == pytest.approx(3.0, rel=1e-3)
    assert _marker_diameter(svg) == pytest.approx(9.0, rel=2e-2)


def _undated(svg: str) -> str:
    svg = re.sub(r"<dc:date>[^<]*</dc:date>", "", svg)
    return re.sub(r"\b[mp][0-9a-f]{10}\b", "ID", svg)  # content-hash ids


def test_a_page_that_is_not_origins_is_unchanged() -> None:
    """Without ``origin_page`` the Origin keys do nothing: same bytes as a panel that never had
    them (the band scale and the marker scale of a framed page still decide, as before)."""
    bare = _panel(
        [
            {"color": "#000000", "width": 1.5},
            {"color": "#ff0000", "width": 0, "marker": True, "marker_size": 7},
        ],
        text={},
    )
    keyed = _panel()  # origin_sized, origin_text: both ignored without origin_page
    keyed_svg = _undated(_svg(keyed, 6.0, scale=False))
    assert _undated(_svg(bare, 6.0, scale=False)) == keyed_svg
    assert _data_line_width(keyed_svg) == pytest.approx(1.5)


def test_notes_and_shapes_marked_origin_pt_are_scaled_and_others_are_not() -> None:
    ov = {
        "annotations": [
            {"x": 1.0, "y": 0.0, "text": "Delay", "size": 18, "origin_pt": True, "corner": True},
            {"x": 2.0, "y": 0.0, "text": "mine", "size": 12, "corner": True},
        ],
        "shapes": [
            {"kind": "line", "x1": 1, "y1": 0, "x2": 2, "y2": 0, "width": 2.0, "origin_pt": True},
            {"kind": "line", "x1": 1, "y1": 1, "x2": 2, "y2": 1, "width": 2.0},
        ],
    }
    out = fps.panel_overrides(ov, None, 0.5)
    assert [a.get("size") for a in out["annotations"]] == [9.0, 12]
    assert [s["width"] for s in out["shapes"]] == [1.0, 2.0]
    assert all("origin_pt" not in a for a in out["annotations"] + out["shapes"])
    svg = _svg(_panel(overrides={"annotations": ov["annotations"]}), 6.0)
    assert _font_size(svg, "Delay") == pytest.approx(18 * 6.0 / TRUE_IN, rel=1e-3)
    assert _font_size(svg, "mine") == pytest.approx(12.0, rel=1e-3)


def test_a_title_size_the_user_set_stays_and_ticks_follow_the_titles() -> None:
    ov = fps.panel_overrides(
        {"axis_titles": {"x": {"size": 9}}}, {"x_title": 18, "y_title": 20}, 0.5
    )
    assert ov["axis_titles"] == {"x": {"size": 9}, "y": {"size": 10.0}}
    assert fps.tick_pt({"x_title": 18, "y_title": 20}) == 18 * fps.TICK_RATIO
    assert fps.tick_pt({"x_title": 18, "tick": 15}) == 15
    assert fps.tick_pt({}) is None and fps.tick_pt(None) is None


def test_the_page_style_scales_text_and_keeps_the_preset_proportions() -> None:
    st = figure_style("default")
    scaled, ov = fps.scaled_style(st, {"x_title": 18, "y_title": 18, "legend": 16}, 0.5)
    assert scaled.font_size == pytest.approx(9.0)
    assert scaled.legend_font_size == pytest.approx(8.0)
    assert scaled.title_font_size == pytest.approx(st.title_font_size * 0.9)
    assert ov == {"label_size": 9.0, "tick_size": 9.0}
    rc = fps.page_rc(st, scaled)
    assert rc["axes.linewidth"] == pytest.approx(0.8 * 0.9)
    assert fps.scaled_style(st, {}, 0.5) == (st, {})
    assert fps.page_rc(st, st) == {}


@pytest.mark.parametrize(
    "spec",
    [
        {"ref_width_in": 0},
        {"ref_width_in": -1},
        {"ref_width_in": 5, "ref_frac": 1.5},
        {},
        {"ref_width_in": "x"},
    ],
)
def test_a_malformed_scale_is_refused(spec: dict[str, object]) -> None:
    with pytest.raises(ValueError, match="origin_page"):
        fps.parse_page_scale(spec)
    assert fps.parse_page_scale(None) is None


def test_f_uses_the_reference_extent() -> None:
    assert fps.PageScale(11.41).factor(5.705) == pytest.approx(0.5)
    assert fps.PageScale(6.0, 0.5).factor(6.0) == pytest.approx(0.5)


def test_a_derived_title_longer_than_its_axis_is_cut_with_an_ellipsis() -> None:
    long = "MELTresults: F, MELTresults: G, PDFs: Normalized Probability"
    panel = _panel(text={"x_title": 18, "y_title": 18})
    object.__setattr__(panel, "y_label", long)
    svg = _svg(panel, 4.0)
    labels = re.findall(r">([^<>]*MELT[^<>]*)<", svg)
    assert labels
    assert labels[0] != long and labels[0].endswith("\u2026") and len(labels[0]) >= 6
    short = _svg(_panel(), 4.0)
    assert "Temperature (K)" in short  # a title that fits is left alone


def test_a_page_label_and_a_note_keep_their_own_size_and_colour() -> None:
    panel = PagePanel(
        x=X,
        series=[("a", np.sin(X))],
        row=0,
        col=0,
        page_rect=(0.15, 0.15, 0.8, 0.75),
        x_label="x",
        y_label="y",
        origin_text={"x_title": 18, "y_title": 18},
        page_labels=[{"text": "(a)", "u": -0.1, "v": -0.05, "pt": 24, "color": "#ff0000"}],
        overrides={
            "annotations": [
                {
                    "x": 1.0,
                    "y": 0.0,
                    "text": "Delay",
                    "size": 18,
                    "origin_pt": True,
                    "corner": True,
                    "color": "#ff0000",
                },
                {
                    "x": 5.0,
                    "y": 0.0,
                    "text": "plain",
                    "size": 18,
                    "origin_pt": True,
                    "corner": True,
                    "color": "not a colour",
                },
            ]
        },
    )
    svg = _svg(panel, 6.0)
    f = 6.0 / TRUE_IN
    assert _font_size(svg, "(a)") == pytest.approx(24 * f, rel=1e-3)
    assert re.search(r"fill: #ff0000[^>]*>\(a\)<", svg) or re.search(
        r"<text[^>]*fill: #ff0000[^>]*>\(a\)", svg
    )
    assert re.search(r"fill: #ff0000[^>]*>Delay<", svg)
    assert not re.search(r"fill: #ff0000[^>]*>plain<", svg)  # a junk colour is never passed on
