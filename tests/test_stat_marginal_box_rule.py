"""The marginal box strip's quantile rule (ledger F-603, F-891).

Origin's default quartiles are the averaging EDF rule, not numpy's linear one. The specimen
of F-891 (``tools/plot_corpus`` ``DataSpec("xy", 1)``: seed 35, 60 rows) read Q3 0.6896 (A) and
0.7921 (B) in Origin against 0.6667 and 0.7710 linear. The rule is opt-in: without it every
number is the one the marginal has always drawn.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_dist2 import draw_marginal
from quantized.calc.statplots_marginal import marginal_geometry, marginal_series

client = TestClient(app)


def _specimen() -> tuple[list[float], list[float]]:
    """The F-891 specimen's two columns, exactly as ``variant_data._xy`` plants them."""
    r = np.random.default_rng(35)
    x = np.round(r.normal(0, 1, 60), 4)
    y = [round(float(v), 4) for v in 0.6 * x + r.normal(0, 0.8, 60)]
    return [float(v) for v in x], y


def test_default_is_the_linear_rule_unchanged() -> None:
    x, y = _specimen()
    m = marginal_series(x, y, kind="box")["marginals"]
    assert m["x"]["q3"] == pytest.approx(0.66665)
    assert m["y"]["q3"] == pytest.approx(0.770975)
    assert marginal_series(x, y, kind="box", box_rule={}) == marginal_series(x, y, kind="box")
    # an unset field of a request is None and counts as unset
    unset = {"quantile": None, "whisker": None, "k": None}
    assert marginal_series(x, y, kind="box", box_rule=unset) == marginal_series(x, y, kind="box")


def test_averaging_rule_matches_origins_specimen_quartiles() -> None:
    x, y = _specimen()
    m = marginal_series(x, y, kind="box", box_rule={"quantile": "avg"})["marginals"]
    assert round(m["x"]["q3"], 4) == 0.6896  # Origin, column A
    assert round(m["y"]["q3"], 4) == 0.7921  # Origin, column B
    # n = 60: the 75th percent point is the mean of the 45th and 46th sorted values
    xs = np.sort(x)
    assert m["x"]["q3"] == pytest.approx((xs[44] + xs[45]) / 2)
    assert m["x"]["q1"] == pytest.approx((xs[14] + xs[15]) / 2)


def test_hand_computed_averaging_quantile() -> None:
    # 1, 2, 4 ... 2048 (F-603's column): Origin draws Q3 = 384, linear gives 320
    v = [float(2**i) for i in range(12)]
    y = list(range(12))
    avg = marginal_series(v, y, kind="box", box_rule={"quantile": "avg"})["marginals"]["x"]
    lin = marginal_series(v, y, kind="box")["marginals"]["x"]
    assert avg["q3"] == 384.0
    assert lin["q3"] == 320.0


def test_rule_reaches_the_strip_geometry_and_group_boxes() -> None:
    x, y = _specimen()
    geo = marginal_geometry(marginal_series(x, y, kind="box", box_rule={"quantile": "avg"}))
    assert round(geo["strips"]["x"]["box"][1], 4) == 0.6896
    assert round(geo["strips"]["y"]["box"][1], 4) == 0.7921
    g = [i % 2 for i in range(60)]
    series = marginal_series(x, y, kind="box", group=g, box_rule={"quantile": "avg"})
    gx = np.sort(np.asarray(x)[np.asarray(g) == 0])  # 30 values: t = 22.5, so Q3 is rank 23
    assert series["marginals"]["groups"]["x"][0]["q3"] == pytest.approx(gx[22])


def test_other_kinds_ignore_the_rule_and_a_bad_rule_is_refused() -> None:
    x, y = _specimen()
    a = marginal_series(x, y, kind="histogram", box_rule={"quantile": "avg"})
    assert a == marginal_series(x, y, kind="histogram")
    with pytest.raises(ValueError, match="quantile"):
        marginal_series(x, y, kind="box", box_rule={"quantile": "bogus"})


def _body(**extra: Any) -> dict[str, Any]:
    x, y = _specimen()
    return {"x": x, "y": y, "kind": "box", **extra}


def test_route_takes_the_rule_and_defaults_to_linear() -> None:
    avg = client.post("/api/statplots/marginal", json=_body(box_rule={"quantile": "avg"}))
    assert avg.status_code == 200, avg.text
    assert round(avg.json()["marginals"]["x"]["q3"], 4) == 0.6896
    plain = client.post("/api/statplots/marginal", json=_body())
    assert round(plain.json()["marginals"]["x"]["q3"], 4) == 0.6667
    bad = client.post("/api/statplots/marginal", json=_body(box_rule={"quantile": "bogus"}))
    assert bad.status_code == 422


def test_export_draws_the_averaged_box() -> None:
    x, y = _specimen()
    fig = Figure()
    FigureCanvasAgg(fig)
    draw_marginal(fig, x, y, kind="box", box_rule={"quantile": "avg"})
    boxes = [c for ax in fig.axes for c in ax.collections if c.get_gid() == "marginal-x-box"]
    assert boxes, "no top box strip drawn"
    assert boxes[0].get_paths()[0].vertices[:, 0].max() == pytest.approx(0.6896, abs=5e-5)


def test_export_route_accepts_the_rule() -> None:
    x, y = _specimen()
    case = {
        "kind": "marginal", "data": [x, y], "format": "svg",
        "marginal": {"kind": "box", "box_rule": {"quantile": "avg"}},
    }
    r = client.post("/api/export/statplot-figure", json=case)
    assert r.status_code == 200, r.text
    bad = {**case, "marginal": {"kind": "box", "box_rule": {"quantile": "bogus"}}}
    assert client.post("/api/export/statplot-figure", json=bad).status_code == 422
