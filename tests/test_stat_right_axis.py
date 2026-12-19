"""A right-hand Y axis on box and violin figures (ledger F-967).

Groups flagged on the right are drawn against their own axis span; the figure is the left span's
drawing with those groups mapped onto it plus a twin axis whose ticks read the true values
(``calc.figure_stat_right_axis``). Defaults are untouched: a request with no ``right`` is
byte-identical. The wire shape is ``fixtures/wire/stat_right_axis.json``, shared with the canvas
twin test (``components/Stage/statRightAxis.test.ts``).
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from _per_test_rng import per_test_rng
from origin_corpus import has_project, origin_corpus_dir
from quantized.app import app
from quantized.calc.figure_stat_axes import _main_axes, _twin_axes
from quantized.calc.figure_stat_right_axis import add_right_axis, right_spaced
from quantized.calc.figure_statplots import draw_statplot_axes
from quantized.calc.figure_styles import figure_style
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

matplotlib.use("Agg")
client = TestClient(app)
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_right_axis.json").read_text("utf-8")
)
STAT = "/api/export/statplot-figure"
_RNG = per_test_rng(3)
LEFT = _RNG.normal(0.03, 0.005, 40).tolist()
R1 = _RNG.normal(0.4, 0.06, 40).tolist()
R2 = _RNG.normal(0.55, 0.05, 40).tolist()
DATA = [LEFT, R1, R2]
LAYOUT = {"looks": [], "right": FIX["right"]}


def _draw(kind: str, layout: dict | None) -> Figure:
    fig = Figure()
    ax = fig.subplots()
    draw_statplot_axes(
        ax, kind, DATA, ["a", "b", "c"], figure_style("default"),
        y_domain=FIX["y_domain"], box_layout=layout,
    )
    return fig


def test_right_groups_land_on_the_left_span_by_the_affine_map() -> None:
    out = right_spaced(DATA, "violin", FIX["y_domain"], LAYOUT)
    assert out[0] is DATA[0]  # a left group is not touched
    (l0, l1), (r0, r1) = FIX["y_domain"], FIX["right"]["lim"]
    for got, raw in zip(out[1:], DATA[1:], strict=True):
        want = l0 + (np.asarray(raw) - r0) * (l1 - l0) / (r1 - r0)
        assert np.allclose(got, want)
    # the right span's ends sit exactly on the left span's ends
    ends = right_spaced([[r0, r1]] * 3, "box", FIX["y_domain"], LAYOUT)[1]
    assert np.allclose(ends, [l0, l1])


def test_no_right_axis_changes_nothing() -> None:
    assert right_spaced(DATA, "box", FIX["y_domain"], None) is DATA
    assert right_spaced(DATA, "box", FIX["y_domain"], {"looks": [], "right": None}) is DATA
    fig = _draw("box", {"looks": []})
    assert len(fig.axes) == 1


@pytest.mark.parametrize("kind", ["box", "violin"])
def test_the_twin_carries_the_right_span_and_title_and_the_main_keeps_the_left(kind: str) -> None:
    fig = _draw(kind, LAYOUT)
    main, twin = fig.axes
    assert main.get_ylim() == pytest.approx(tuple(FIX["y_domain"]))
    assert twin.get_ylim() == pytest.approx(tuple(FIX["right"]["lim"]))
    assert twin.get_ylabel() == "Right title"
    assert _main_axes(fig) == [main] and _twin_axes(fig, [main]) == [twin]  # sized like the main
    assert not main.yaxis.get_tick_params(which="major")["right"]  # the right ticks are the twin's
    # every drawn mark sits inside the plot: a right-hand group was mapped, not left off-scale
    lo, hi = main.get_ylim()
    ys = [y for line in main.lines for y in np.asarray(line.get_ydata(), dtype=float)]
    ys += [y for c in main.collections for p in c.get_paths() for y in p.vertices[:, 1]]
    assert ys and all(lo - 1e-9 <= y <= hi + 1e-9 for y in ys)


def test_a_malformed_request_is_refused_never_drawn_on_one_axis() -> None:
    with pytest.raises(ValueError, match="one per group"):
        right_spaced(DATA, "box", FIX["y_domain"], {"right": {**FIX["right"], "on": [True]}})
    with pytest.raises(ValueError, match="left span"):
        right_spaced(DATA, "box", None, LAYOUT)
    with pytest.raises(ValueError, match="lo < hi"):
        right_spaced(DATA, "box", FIX["y_domain"], {"right": {**FIX["right"], "lim": [1, 1]}})
    with pytest.raises(ValueError, match="applies to"):
        add_right_axis(Figure().subplots(), "strip", 3, FIX["y_domain"], LAYOUT)


def _body(kind: str, **more: object) -> dict:
    return {
        "kind": kind, "data": DATA, "labels": ["a", "b", "c"], "fmt": "png", "dpi": 60,
        "y_domain": FIX["y_domain"],
        # a copy: the 422 test edits its body, and FIX is shared by every test
        "box_layout": {"looks": [], "right": copy.deepcopy(FIX["right"])},
        **more,
    }


@pytest.mark.parametrize("kind", ["box", "violin"])
def test_the_route_draws_it_and_an_absent_right_is_byte_identical(kind: str) -> None:
    plain = {**_body(kind), "box_layout": None}
    a = client.post(STAT, json=plain)
    b = client.post(STAT, json={**plain, "box_layout": {"looks": []}})
    assert a.status_code == b.status_code == 200 and a.content == b.content
    right = client.post(STAT, json=_body(kind))
    assert right.status_code == 200 and right.content != a.content


def test_the_route_422s_a_bad_right_axis() -> None:
    bad = _body("violin")
    bad["box_layout"]["right"]["on"] = [True, False]
    assert client.post(STAT, json=bad).status_code == 422
    nodomain = {**_body("box"), "y_domain": None}
    assert client.post(STAT, json=nodomain).status_code == 422
    flat = {**_body("box")}
    flat["box_layout"]["right"]["lim"] = [0.7, 0.2]
    assert client.post(STAT, json=flat).status_code == 422


# ---- the corpus: ZPL_16violins (F-967) ----------------------------------------------------------

_ZPL = origin_corpus_dir() / (
    "public/howgoods_Diamond-color-centers-python-code/Origin/ZPL_violin.opju"
)
real = pytest.mark.realdata


@real
def test_zpl_16violins_draws_four_left_eleven_right_with_origins_axes() -> None:
    """The page Origin saves: NV plots on the left axis (0.01 to 0.07), the others on a right
    axis of -0.1 to 0.9 in steps of 0.1 titled as the file titles it. Every number and title of
    the right axis stays inside the figure (clipped text at the page edge is a defect), and the
    route draws it."""
    if not has_project(_ZPL):
        pytest.skip("ZPL_violin not in the local corpus")
    raw = _ZPL.read_bytes()
    prim, books = read_origin_project_all(_ZPL, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    fig = next(f for f in figs if f.get("name") == "ZPL_16violins")
    right = set(fig["stat_right_y"]["right"])
    rng = fig["stat_right_y_range"]
    book = books[0]
    cols = [np.asarray(book.time, dtype=float)] + [
        np.asarray(book.values, dtype=float)[:, i] for i in range(14)
    ]
    letters = [str(c["y"]) for c in fig["curves"]]
    data = [c[np.isfinite(c)].tolist() for c in cols]
    layout = {
        "looks": [],
        "right": {
            "on": [letter in right for letter in letters],
            "lim": [rng["from"], rng["to"]],
            "title": fig["y2_title"],
            "step": rng["step"],
        },
    }
    assert sum(layout["right"]["on"]) == 11 and layout["right"]["title"] == "SiV-GeV-SnV DWF"
    domain = [fig["y_from"], fig["y_to"]]
    f = Figure(figsize=(6, 4))
    canvas = FigureCanvasAgg(f)
    ax = f.subplots()
    draw_statplot_axes(
        ax, "violin", data, [str(i) for i in range(15)], figure_style("default"),
        y_domain=domain, box_layout=layout,
    )
    f.tight_layout()
    canvas.draw()
    main, twin = f.axes
    assert main.get_ylim() == pytest.approx((0.01, 0.07))
    assert twin.get_ylim() == pytest.approx((-0.1, 0.9))
    shown = [t.get_text().replace("−", "-") for t in twin.get_yticklabels()]
    want = [round(-0.1 + 0.1 * k, 1) for k in range(11)]
    assert [float(s) for s in shown if s] == pytest.approx(want)
    page = f.bbox
    for text in (*twin.get_yticklabels(), twin.yaxis.label):
        if text.get_text():
            box = text.get_window_extent(canvas.get_renderer())
            assert page.x0 <= box.x0 and box.x1 <= page.x1
            assert page.y0 <= box.y0 and box.y1 <= page.y1
    # and the route draws the same request
    spec = {"kind": "violin", "data": data, "labels": [str(i) for i in range(15)], "fmt": "png",
            "dpi": 60, "y_domain": domain, "box_layout": layout}
    assert client.post(STAT, json=spec).status_code == 200
