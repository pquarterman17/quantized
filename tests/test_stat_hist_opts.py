"""The Stat histogram's opt-in options (item 53: S42, S44, S45, S46): fixed bins, heights, the
cumulative line and the fitted families. Expectations are recomputed with numpy / scipy here, never
read back from the code under test."""

from __future__ import annotations

import math
from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy import stats as sps

from _per_test_rng import per_test_rng

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.app import create_app  # noqa: E402
from quantized.calc.figure_hist_multi import draw_histogram_multi  # noqa: E402
from quantized.calc.figure_hist_opts import legend_row_pad, lift_title  # noqa: E402
from quantized.calc.figure_text_fonts import apply_text_fonts  # noqa: E402
from quantized.calc.statplots import histogram, histogram_multi  # noqa: E402
from quantized.calc.statplots_cdf import cdf_series  # noqa: E402
from quantized.calc.statplots_hist_opts import (  # noqa: E402
    MAX_BINS,
    bin_counts,
    fixed_bins,
    histogram_options,
    outside_note,
)

RNG = per_test_rng(7)
V = np.round(RNG.gamma(3.0, 2.0, 400), 3)
W = np.round(RNG.gamma(5.0, 1.5, 300), 3)


def test_rule_path_matches_numpy_with_a_height() -> None:
    """No fixed bins: the edges are the named rule's, the counts numpy's."""
    r = histogram_options([V], bins="sturges", height="count")
    counts, edges = np.histogram(V, bins="sturges")
    np.testing.assert_allclose(r["edges"], edges)
    np.testing.assert_allclose(r["series"][0]["counts"], counts)


@pytest.mark.parametrize("closed", ["left", "right"])
def test_fixed_width_counts_match_numpy(closed: str) -> None:
    spec = {"width": 1.5, "begin": 0.0, "end": 30.0, "closed": closed}
    r = histogram_options([V], fixed=spec)
    edges = 0.0 + 1.5 * np.arange(21)
    np.testing.assert_allclose(r["edges"], edges)
    if closed == "left":
        ref = np.histogram(V, bins=edges)[0]
    else:  # (a, b]: mirror the data and the edges, count left-closed, mirror back
        ref = np.histogram(-V, bins=-edges[::-1])[0][::-1]
    np.testing.assert_allclose(r["series"][0]["raw"], ref)
    assert r["outside"] == int(np.sum((V < 0) | (V > 30)))


def test_closed_side_owns_an_interior_edge() -> None:
    edges = np.array([0.0, 1.0, 2.0, 3.0])
    v = np.array([0.0, 1.0, 2.0, 3.0])
    left, _ = bin_counts(v, edges, "left")
    right, _ = bin_counts(v, edges, "right")
    assert left.tolist() == [1, 1, 2]  # [0,1) [1,2) [2,3] (last takes its right edge)
    assert right.tolist() == [2, 1, 1]  # [0,1] (first takes its left) (1,2] (2,3]


def test_values_outside_are_left_out_and_counted() -> None:
    r = histogram_options([[0.5, 1.5, 9.0, -3.0]], fixed={"width": 1, "begin": 0, "end": 3})
    assert r["series"][0]["raw"] == [1.0, 1.0, 0.0] and r["outside"] == 2
    assert r["note"] == "2 values outside 0 to 3 are not shown"
    assert outside_note(1, [0.0, 3.0]) == "1 value outside 0 to 3 is not shown"
    assert outside_note(0, [0.0, 3.0]) is None


def test_blank_begin_end_pool_every_column() -> None:
    r = histogram_options([V, W], fixed={"width": 2})
    pooled = np.concatenate([V, W])
    assert r["edges"][0] == pooled.min()
    assert r["edges"][-1] >= pooled.max()
    assert r["outside"] == 0
    assert sum(sum(s["raw"]) for s in r["series"]) == pooled.size


def test_number_of_bins() -> None:
    r = histogram_options([V], fixed={"count": 8, "begin": 0, "end": 16})
    np.testing.assert_allclose(r["edges"], np.linspace(0, 16, 9))


@pytest.mark.parametrize(
    ("spec", "why"),
    [
        ({"width": 0.0001, "begin": 0, "end": 30}, "makes 300000 bins; at most 2000"),
        ({"width": 1, "begin": 5, "end": 5}, "end must be above the begin"),
        ({"width": 1, "begin": 5, "end": 2}, "end must be above the begin"),
        ({"width": 1, "count": 4}, "not both"),
        ({"begin": 0}, "not neither"),
        ({"width": -1}, "greater than 0"),
        ({"count": MAX_BINS + 1}, "from 1 to"),
        ({"width": 1, "closed": "middle"}, "left or right"),
    ],
)
def test_refusals_say_why(spec: dict[str, Any], why: str) -> None:
    with pytest.raises(ValueError, match=why):
        histogram_options([V], fixed=spec)


def test_the_cap_is_2000_bins_exactly() -> None:
    histogram_options([V], fixed={"width": 30 / MAX_BINS, "begin": 0, "end": 30})
    with pytest.raises(ValueError, match="at most 2000"):
        histogram_options([V], fixed={"width": 30 / (MAX_BINS + 1), "begin": 0, "end": 30})
    assert fixed_bins(None) is None


@pytest.mark.parametrize("height", ["count", "percent", "probability", "density"])
def test_heights_against_numpy(height: str) -> None:
    r = histogram_options([V, W], bins="fd", height=height)
    edges = np.asarray(r["edges"])
    w = np.diff(edges)
    for col, s in zip([V, W], r["series"], strict=True):
        c = np.histogram(col, bins=edges)[0].astype(float)
        want = {
            "count": c, "percent": 100 * c / c.sum(), "probability": c / c.sum(),
            "density": np.histogram(col, bins=edges, density=True)[0],
        }[height]
        np.testing.assert_allclose(s["counts"], want, rtol=1e-12)
    s0 = np.asarray(r["series"][0]["counts"])
    total = {"count": V.size, "percent": 100, "probability": 1}.get(height)
    if total is not None:
        assert math.isclose(s0.sum(), total)
    else:
        assert math.isclose(float((s0 * w).sum()), 1.0)
    assert r["caption"] == height.capitalize()


def test_height_off_leaves_the_default_alone() -> None:
    """The route keeps the named-rule path with no option: the numbers are numpy's, as before."""
    h = histogram(V, bins="fd")
    r = histogram_options([V], bins="fd")
    np.testing.assert_allclose(r["series"][0]["counts"], h["counts"])


def test_cumulative_percent() -> None:
    r = histogram_options([V, W], fixed={"width": 2, "begin": 0, "end": 40}, cumulative=True)
    edges = np.asarray(r["edges"])
    for col, s in zip([V, W], r["series"], strict=True):
        ref = 100 * np.concatenate([[0], np.cumsum(np.histogram(col, bins=edges)[0])]) / col.size
        np.testing.assert_allclose(s["cumulative"], ref)
        assert s["cumulative"][0] == 0 and math.isclose(s["cumulative"][-1], 100.0)


@pytest.mark.parametrize("dist", ["lognorm", "expon", "weibull_min", "gamma"])
@pytest.mark.parametrize("height", ["count", "percent", "probability", "density"])
def test_fit_families_are_mle_with_loc_zero_and_scaled(dist: str, height: str) -> None:
    r = histogram_options([V], fixed={"width": 1, "begin": 0, "end": 40}, height=height, fit=dist)
    rv = getattr(sps, dist)
    params = rv.fit(V, floc=0)
    f = r["fit"]
    assert f["params"][-2] == 0.0
    np.testing.assert_allclose(f["params"], params, rtol=1e-9)
    n = V.size
    scale = {"count": n * 1.0, "percent": 100.0, "probability": 1.0, "density": 1.0}[height]
    x = np.asarray(f["x"])
    np.testing.assert_allclose(f["pdf"], rv.pdf(x, *params) * scale, rtol=1e-9)
    assert x[0] == 0 and x[-1] == 40
    assert f["note"].startswith(("lognormal", "exponential", "Weibull", "gamma"))


def test_closed_forms_of_the_mle() -> None:
    logs = np.log(V)
    f = histogram_options([V], fit="lognorm")["fit"]
    assert math.isclose(f["params"][0], float(logs.std()), rel_tol=1e-6)
    assert math.isclose(f["params"][2], math.exp(float(logs.mean())), rel_tol=1e-6)
    e = histogram_options([V], fit="expon")["fit"]
    assert math.isclose(e["params"][1], float(V.mean()), rel_tol=1e-6)


@pytest.mark.parametrize("dist", ["lognorm", "expon", "weibull_min", "gamma"])
def test_positive_families_refuse_a_value_at_or_below_zero(dist: str) -> None:
    for bad in (0.0, -1.0):
        with pytest.raises(ValueError, match=r"needs every value above 0 \(the smallest is"):
            histogram_options([[bad, 1.0, 2.0, 3.0]], fit=dist)
        with pytest.raises(ValueError, match="above 0"):
            histogram([bad, 1.0, 2.0, 3.0], fit=dist)
        with pytest.raises(ValueError, match="above 0"):
            cdf_series([[bad, 1.0, 2.0, 3.0]], fit=dist)


def test_the_old_families_are_unchanged_and_the_cdf_fits_a_new_one() -> None:
    h = histogram(V, fit="norm")
    mu, sd = sps.norm.fit(V)
    np.testing.assert_allclose(h["fit"]["params"], [mu, sd])
    assert "note" not in h["fit"]  # a plain default request gains nothing
    c = cdf_series([V], fit="gamma")["series"][0]["fit"]
    np.testing.assert_allclose(c["params"], sps.gamma.fit(V, floc=0), rtol=1e-9)


def test_fit_is_for_one_column() -> None:
    with pytest.raises(ValueError, match="one column"):
        histogram_options([V, W], fit="norm")


def test_a_default_fit_is_a_density() -> None:
    r = histogram_options([V], fixed={"width": 1, "begin": 0, "end": 40}, fit="norm")
    assert r["height"] == "density"


# ── the routes (the screen) ──────────────────────────────────────────────────
client = TestClient(create_app())


def test_route_lone_with_options_and_without() -> None:
    plain = client.post("/api/statplots/histogram", json={"data": V.tolist()}).json()
    np.testing.assert_allclose(plain["counts"], np.histogram(V, bins="fd")[0])
    r = client.post(
        "/api/statplots/histogram",
        json={"data": V.tolist(), "fixed": {"width": 2, "begin": 0, "end": 40}, "height": "percent",
              "cumulative": True},
    ).json()
    assert r["caption"] == "Percent" and len(r["series"][0]["cumulative"]) == r["n_bins"] + 1


def test_route_multi_and_refusals_are_422() -> None:
    r = client.post(
        "/api/statplots/histogram-multi",
        json={"columns": [V.tolist(), W.tolist()], "height": "density"},
    )
    assert r.status_code == 200
    assert len(r.json()["series"]) == 2
    bad = client.post(
        "/api/statplots/histogram-multi",
        json={"columns": [V.tolist()], "fixed": {"width": 1e-5, "begin": 0, "end": 30}},
    )
    assert bad.status_code == 422 and "at most 2000" in bad.json()["detail"]
    bad = client.post("/api/statplots/histogram", json={"data": V.tolist(), "fixed": {"begin": 1}})
    assert bad.status_code == 422
    neg = client.post("/api/statplots/histogram", json={"data": [-1.0, 2.0, 3.0], "fit": "gamma"})
    assert neg.status_code == 422 and "above 0" in neg.json()["detail"]


# ── the export draws the same numbers ────────────────────────────────────────
def _bars(ax: Any) -> list[list[float]]:
    return [[p.get_height() for p in c.patches] for c in ax.containers]


def test_export_bars_and_cumulative_equal_the_screen_result() -> None:
    spec = {"width": 2, "begin": 0, "end": 40}
    opts = {"fixed": spec, "height": "probability", "cumulative": True, "stack": False}
    fig, ax = plt.subplots()
    draw_histogram_multi(ax, [V, W], ["v", "w"], "fd", ["#1f77b4", "#ff7f0e"], opts=opts)
    want = histogram_options([V, W], fixed=spec, height="probability", cumulative=True)
    got = _bars(ax)
    np.testing.assert_allclose(got[0], want["series"][0]["counts"])
    np.testing.assert_allclose(got[1], want["series"][1]["counts"])
    right = fig.axes[1]
    assert right.get_ylim() == (0.0, 100.0) and right.get_ylabel() == "Cumulative %"
    np.testing.assert_allclose(right.lines[0].get_ydata(), want["series"][0]["cumulative"])
    np.testing.assert_allclose(right.lines[0].get_xdata(), want["edges"])
    leg = ax.get_legend()
    assert leg is not None and not leg.get_frame_on()  # one row above the frame, no box
    assert leg._ncols == 3 and leg._loc == 3  # one column per entry, anchored lower left
    anchor = leg.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
    assert anchor.x0 == 0  # left-aligned with the frame
    assert anchor.y0 > 1.0  # above it
    texts = [t.get_text() for t in ax.get_legend().get_texts()]
    assert texts == ["v", "w", "Cumulative %"]  # one neutral key: each line has its series' colour
    plt.close(fig)


@pytest.mark.parametrize("size", [8, 20])
def test_a_title_stands_above_the_legend_row_of_a_cumulative_line(size: int) -> None:
    opts = {"fixed": {"width": 2, "begin": 0, "end": 40}, "cumulative": True, "stack": False}
    fig, ax = plt.subplots()
    draw_histogram_multi(ax, [V, W], ["v", "w"], "fd", ["#1f77b4", "#ff7f0e"], opts=opts)
    ax.set_title("A title wide enough to meet the legend row", pad=legend_row_pad(ax))
    apply_text_fonts(ax, {"legend": {"size": size}, "title": {"size": 15, "italic": True}})
    lift_title(ax)
    fig.tight_layout()
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    row = ax.get_legend().get_window_extent(renderer)
    title = ax.title.get_window_extent(renderer)
    assert row.y0 >= ax.get_window_extent(renderer).y1  # the row is above the frame
    assert title.y0 >= row.y1 and title.y1 <= fig.bbox.y1  # the title above the row, on the page
    assert (ax.title.get_fontsize(), ax.title.get_fontstyle()) == (15, "italic")
    plt.close(fig)


def test_any_other_legend_leaves_the_title_where_it_was() -> None:
    fig, ax = plt.subplots()
    ax.plot([0, 1], label="a")
    ax.legend()
    assert legend_row_pad(ax) is None
    plt.close(fig)


def test_export_lone_fit_curve_is_scaled_to_the_height() -> None:
    opts = {"fixed": {"width": 1, "begin": 0, "end": 40}, "height": "count", "stack": False}
    fig, ax = plt.subplots()
    draw_histogram_multi(ax, [V], ["v"], "fd", None, opts=opts, fit="gamma")
    want = histogram_options([V], fixed=opts["fixed"], height="count", fit="gamma")
    np.testing.assert_allclose(ax.lines[0].get_ydata(), want["fit"]["pdf"])
    plt.close(fig)


def test_export_route_end_to_end_and_default_bytes() -> None:
    body = {"kind": "histogram", "data": V.tolist(), "fmt": "png", "x_label": "v",
            "y_label": "Percent",
            "dist3": {"type": "stack", "stack": False, "fixed": {"width": 2, "begin": 0, "end": 40},
                      "height": "percent", "cumulative": True}}
    r = client.post("/api/export/statplot-figure", json=body)
    assert r.status_code == 200 and r.content[:4] == b"\x89PNG"
    stacked = {**body, "dist3": {**body["dist3"], "stack": True}}
    assert client.post("/api/export/statplot-figure", json=stacked).status_code == 422
    # the plain request keeps its numpy bins (test_calc_figure_statplots pins the figure itself)
    plain = client.post(
        "/api/export/statplot-figure", json={"kind": "histogram", "data": V.tolist(), "fmt": "png"}
    )
    assert plain.status_code == 200


def test_histogram_multi_default_is_untouched() -> None:
    m = histogram_multi([V, W], bins="fd")
    r = histogram_options([V, W], bins="fd")
    np.testing.assert_allclose(r["edges"], m["edges"])
    for a, b in zip(r["series"], m["series"], strict=True):
        np.testing.assert_allclose(a["counts"], b["counts"])


def test_export_footnote_names_the_left_out_values_and_the_fit() -> None:
    from quantized.calc.statplots_hist_breaks import hist_cut_note

    opts = {"fixed": {"width": 5, "begin": 0, "end": 10}, "stack": False}
    note = hist_cut_note([[1.0, 2.0, 3.0, 50.0]], "fd", opts, "gamma")
    assert note is not None
    head = "1 value outside 0 to 10 is not shown and left out of the fit\ngamma fit: shape = "
    assert note.startswith(head)
    plain = hist_cut_note([[1.0, 2.0]], "fd", {"stack": False}, "norm")
    assert plain is None  # a plain request gains no note


def test_curve_and_cumulative_take_the_styles_line_width_with_and_without_fixed() -> None:
    """The fitted curve keeps the export style's line width when a bin width is set."""
    for fixed in (None, {"width": 1, "begin": 0, "end": 40}):
        opts: dict[str, Any] = {"height": "count", "cumulative": True, "stack": False}
        if fixed:
            opts["fixed"] = fixed
        fig, ax = plt.subplots()
        draw_histogram_multi(ax, [V], ["v"], "fd", None, opts=opts, fit="gamma", line_width=2.75)
        assert ax.lines[0].get_linewidth() == 2.75  # the fitted curve
        assert fig.axes[1].lines[0].get_linewidth() == 2.75  # the cumulative line
        plt.close(fig)


def test_the_note_says_values_outside_are_left_out_of_the_fit() -> None:
    data = [[1.0, 2.0, 3.0, 4.0, 50.0]]
    fixed = {"width": 5, "begin": 0, "end": 10}
    r = histogram_options(data, fixed=fixed, fit="gamma")
    assert r["note"] == "1 value outside 0 to 10 is not shown and left out of the fit"
    r2 = histogram_options(data, fixed=fixed)
    assert r2["note"] == "1 value outside 0 to 10 is not shown"
    # the fit is the one of the values inside, nothing else
    inside = sps.gamma.fit([1.0, 2.0, 3.0, 4.0], floc=0)
    np.testing.assert_allclose(r["fit"]["params"], inside, rtol=1e-9)


@pytest.mark.parametrize("style", ["default", "nature"])
def test_the_figure_path_hands_the_styles_line_width_to_the_curve(
    style: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    import quantized.calc.figure_statplots as fs
    from quantized.calc.figure_styles import figure_style

    seen: list[float] = []
    real = fs.draw_histogram_multi

    def spy(*a: Any, **k: Any) -> None:
        seen.append(k["line_width"])
        real(*a, **k)

    monkeypatch.setattr(fs, "draw_histogram_multi", spy)
    fs.render_statplot_figure(
        "histogram", V.tolist(), fmt="png", style=style, fit="gamma",
        dist2={"fixed": {"width": 1, "begin": 0, "end": 40}, "stack": False},
    )
    assert seen == [figure_style(style).line_width]


def test_fit_notes_use_the_names_a_user_knows_with_four_digits() -> None:
    from quantized.calc.statplots_fitdist import fit_note

    assert fit_note("norm", (5.0, 2.0)) == "normal fit: mean = 5, SD = 2"
    lognormal = "lognormal fit: mean of ln x = 2, SD of ln x = 0.5"
    assert fit_note("lognorm", (0.5, 0.0, math.e**2)) == lognormal
    assert fit_note("gamma", (3.48464, 0.0, 1.67848)) == "gamma fit: shape = 3.485, scale = 1.678"
    weibull = "Weibull fit: shape = 1.5, scale = 12.35"
    assert fit_note("weibull_min", (1.5, 0.0, 12.3456)) == weibull
    assert fit_note("expon", (0.0, 4.0)) == "exponential fit: mean = 4, rate = 0.25"
    assert fit_note("uniform", (1.0, 3.0)) == "uniform fit: from = 1, to = 4"
    assert fit_note("laplace", (1.0, 2.0)) == "Laplace fit: location = 1, scale = 2"
    for dist in ("lognorm", "expon", "weibull_min", "gamma"):
        assert "loc" not in fit_note(dist, (1.0, 0.0, 2.0) if dist != "expon" else (0.0, 2.0))


def test_the_fit_note_is_the_same_string_on_screen_and_in_the_export() -> None:
    from quantized.calc.statplots_hist_breaks import hist_cut_note
    from quantized.calc.statplots_hist_opts import extra_note

    fixed = {"width": 1, "begin": 0, "end": 5}  # values above 5 are left out: two clauses
    r = histogram_options([V], fixed=fixed, fit="gamma")
    opts = {"fixed": fixed, "stack": False}
    assert hist_cut_note([V.tolist()], "fd", opts, "gamma") == extra_note(r, "\n")
    assert r["fit"]["note"] in (extra_note(r) or "")
