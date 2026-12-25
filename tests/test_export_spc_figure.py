"""SPC figure export: the exported figure draws the calc result's own per-point limits."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.calc.figure_render import new_figure, render_scope
from quantized.calc.figure_spc import draw_spc_chart
from quantized.calc.spc_charts import control_chart

G = [
    [10, 12, 14],
    [9, 10, 11, 12, 13],
    [11, 13, 14, 14],
    [10, 12, 12, 13, 13],
    [14, 16],
    [9, 11, 12, 12],
]  # fixture of tests/test_calc_spc_varying.py
FOLLOW = [[m - 1, m, m, m + 1] for m in (12.5, 14.75, 13.0, 13.5, 13.25)]


def _res(**kw: object) -> dict:
    sg = (
        [[float(v) for v in g] for g in G[:4] + FOLLOW]
        if kw.get("baseline")
        else [[float(v) for v in g] for g in G]
    )
    return control_chart("xbar-r", subgroups=sg, rules=["we1"], **kw)  # type: ignore[arg-type]


def _lines(res: dict) -> dict[str, np.ndarray]:
    with render_scope({}):
        fig = new_figure(figsize=(7, 6))
        axes = draw_spc_chart(
            fig, res["panels"], phases=res["phases"], limits_mode=res["limits_mode"]
        )
        out = {}
        for ax in axes:
            for ln in ax.get_lines():
                gid = ln.get_gid()
                if gid and gid.startswith("spc-") and gid != "spc-phase-boundary":
                    out[gid] = np.asarray(ln.get_ydata(), dtype=float)
        return out


def test_figure_draws_the_same_limit_arrays_as_the_result() -> None:
    for res in (_res(), _res(baseline=[0, 4])):
        drawn = _lines(res)
        for p in res["panels"]:
            for key in ("ucl", "lcl"):
                want = np.array([np.nan if v is None else v for v in p[key]], dtype=float)
                got = drawn[f"spc-{key}-{p['name']}"]
                assert np.allclose(got, want, equal_nan=True, rtol=0, atol=1e-12)
            pts = np.array([np.nan if v is None else v for v in p["values"]], dtype=float)
            assert np.allclose(drawn[f"spc-points-{p['name']}"], pts, equal_nan=True)
    # the staircase: R-panel centre follows n_i
    r = _res()
    assert np.allclose(_lines(r)["spc-center-R"], r["panels"][1]["center_line"])


def test_route_exports_svg_and_pdf_with_phase_legend(client: TestClient) -> None:
    res = _res(baseline=[0, 4])
    body = {
        "panels": res["panels"],
        "phases": res["phases"],
        "limits_mode": res["limits_mode"],
        "title": "Phase I / II",
        "fmt": "svg",
    }
    r = client.post("/api/export/spc-chart-figure", json=body)
    assert r.status_code == 200, r.text
    svg = r.content.decode()
    assert "Phase I (limits computed)" in svg and "Phase II (baseline limits applied)" in svg
    assert "spc-phase-boundary" in svg and "spc-ucl-X-bar" in svg
    pdf = client.post("/api/export/spc-chart-figure", json={**body, "fmt": "pdf"})
    assert pdf.content.startswith(b"%PDF")
    frozen = _res()  # unequal sizes, computed limits, no phases
    ok = client.post(
        "/api/export/spc-chart-figure", json={"panels": frozen["panels"], "fmt": "svg"}
    )
    assert ok.status_code == 200
    bad = client.post("/api/export/spc-chart-figure", json={"panels": [], "fmt": "svg"})
    assert bad.status_code == 422


def test_individuals_chart_exports_with_moving_range_at_its_observation(
    client: TestClient,
) -> None:
    x = [1.0, 2.0, 4.0, 3.0, 30.0, 29.0]
    body = client.post("/api/stats/control-chart", json={"chart": "imr", "values": x}).json()
    mr = body["panels"][1]
    # MR_i = |x_i - x_(i-1)| sits at observation i; observation 1 has none.
    assert mr["values"] == [None, 1.0, 2.0, 1.0, 27.0, 1.0]
    assert len(mr["ucl"]) == len(mr["lcl"]) == len(x)
    assert mr["beyond_limits"] == [4]  # the jump into observation 5
    r = client.post(
        "/api/export/spc-chart-figure", json={"panels": body["panels"], "fmt": "svg"}
    )
    assert r.status_code == 200, r.text
    assert "spc-points-Moving range" in r.content.decode()


def test_x_axis_says_observation_on_charts_of_single_values() -> None:
    names = {"imr": "Observation", "ewma": "Observation", "cusum": "Observation"}
    for chart, want in names.items():
        res = control_chart(chart, values=[1.0, 2.0, 1.5, 1.7, 1.2])
        with render_scope({}):
            fig = new_figure()
            assert draw_spc_chart(fig, res["panels"])[-1].get_xlabel() == want
