"""/api/force-curve: analyze, header and figure over real HTTP validation."""

from __future__ import annotations

import re

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _force_sim import simulate


def _body(**over: object) -> dict[str, object]:
    sim = simulate(k=0.5, sens=60.0, fa=10.0, noise_nm=0.2, seed=1)
    body: dict[str, object] = {
        "z": sim.z.tolist(),
        "y": sim.v.tolist(),
        "z_unit": "nm",
        "defl_unit": "V",
        "spring_constant": 0.5,
        "spring_source": "typed",
        "sensitivity": 60.0,
        "sensitivity_source": "typed",
    }
    body.update(over)
    return body


def test_analyze_a_trace_splits_and_reports_every_quantity(client: TestClient) -> None:
    r = client.post("/api/force-curve/analyze", json=_body())
    assert r.status_code == 200, r.text
    d = r.json()
    q = d["quantities"]
    assert q["adhesion_force"]["value"] == pytest.approx(10.0, abs=3 * q["adhesion_force"]["error"])
    assert q["contact_point"]["value"] == pytest.approx(120.0, abs=3 * q["contact_point"]["error"])
    assert q["spring_constant"]["source"] == "typed"
    assert d["unit"] == "nm" and d["z_direction"] == "toward"
    assert [b["name"] for b in d["branches"]] == ["approach", "retract"]
    a, rt = d["branches"]
    assert len(a["z"]) == len(a["force"]) == len(a["separation"]) == len(a["baseline"])
    assert a["baseline_z"] is not None and rt["baseline_z"] is not None
    assert d["turn_row"] == pytest.approx(599, abs=3) and len(d["runs"]) == 2


def test_analyze_missing_calibration_returns_volts_and_no_force(client: TestClient) -> None:
    r = client.post("/api/force-curve/analyze", json=_body(sensitivity=None))
    assert r.status_code == 200
    d = r.json()
    assert d["unit"] == "V"
    assert all(b["force"] is None and b["separation"] is None for b in d["branches"])
    assert any("sensitivity" in w for w in d["warnings"])
    assert d["quantities"]["adhesion_force"]["unit"] == "V"


def test_columns_layout_with_the_retracts_own_z(client: TestClient) -> None:
    sim = simulate(k=0.5, sens=60.0, fa=10.0, noise_nm=0.2, seed=2)
    za, va = sim.approach
    zr, vr = sim.retract
    oa, orr = np.argsort(za), np.argsort(zr)
    r = client.post(
        "/api/force-curve/analyze",
        json=_body(
            layout="columns",
            z=za[oa].tolist(),
            y=va[oa].tolist(),
            z_retract=zr[orr].tolist(),
            y_retract=vr[orr].tolist(),
        ),
    )
    assert r.status_code == 200, r.text
    q = r.json()["quantities"]["adhesion_force"]
    assert q["value"] == pytest.approx(10.0, abs=3 * q["error"])
    assert r.json()["turn_row"] is None


def test_single_sweep_role(client: TestClient) -> None:
    sim = simulate(k=0.5, sens=60.0, fa=10.0, noise_nm=0.2, seed=2, approach_only=True)
    r = client.post("/api/force-curve/analyze", json=_body(z=sim.z.tolist(), y=sim.v.tolist()))
    assert r.status_code == 200, r.text
    d = r.json()
    assert [b["name"] for b in d["branches"]] == ["approach"]
    assert any("no retract" in n for n in d["notes"])


def test_bad_unit_and_bad_lengths_are_422_with_a_reason(client: TestClient) -> None:
    r = client.post("/api/force-curve/analyze", json=_body(z_unit="V"))
    assert r.status_code == 422 and "not a length" in r.text
    r = client.post("/api/force-curve/analyze", json=_body(defl_unit="counts"))
    assert r.status_code == 422 and "not a length, a voltage or a force" in r.text
    r = client.post("/api/force-curve/analyze", json={**_body(), "y": [1.0, 2.0]})
    assert r.status_code == 422
    r = client.post("/api/force-curve/analyze", json=_body(spring_constant=-1.0))
    assert r.status_code == 422


def test_header_reads_each_vendors_keys(client: TestClient) -> None:
    note = (
        "Foo: 1\nSpringConstant: 0.018189\nInvOLS: 1e-07\nBar: 2\n"
        "SpringConstant: 0.02\nInvols: 1.2e-07\n"
    )
    r = client.post("/api/force-curve/header", json={"metadata": {"igor_note": note}})
    d = r.json()
    assert d["spring_constant"]["value"] == pytest.approx(0.02)  # the last one written wins
    assert d["sensitivity"]["value"] == pytest.approx(120.0)  # m/V -> nm/V
    assert "Asylum" in d["spring_constant"]["source"]
    r = client.post(
        "/api/force-curve/header", json={"metadata": {"wsxm_force_constant": "5.33904 N/m"}}
    )
    assert r.json()["spring_constant"]["value"] == pytest.approx(5.33904)
    assert r.json()["sensitivity"] is None
    r = client.post(
        "/api/force-curve/header",
        json={"metadata": {"bruker_spring_constant": 90.0, "bruker_deflection_sensitivity": 72.7}},
    )
    assert r.json()["sensitivity"]["value"] == pytest.approx(72.7)
    r = client.post("/api/force-curve/header", json={"metadata": {"Spring constant": "40 pN/nm"}})
    assert r.json()["spring_constant"]["value"] == pytest.approx(0.04)
    r = client.post("/api/force-curve/header", json={"metadata": {"title": "nothing here"}})
    assert r.json() == {"spring_constant": None, "sensitivity": None, "notes": []}


@pytest.mark.parametrize(
    ("fmt", "magic", "mime"),
    [
        ("png", b"\x89PNG", "image/png"),
        ("pdf", b"%PDF", "application/pdf"),
        ("svg", b"<?xml", "image/svg+xml"),
    ],
)
def test_figure_formats(client: TestClient, fmt: str, magic: bytes, mime: str) -> None:
    r = client.post(
        "/api/force-curve/figure",
        json={**_body(), "fmt": fmt, "title": "Simulated", "filename": "a b/c"},
    )
    assert r.status_code == 200, r.text[:200]
    assert r.headers["content-type"].startswith(mime)
    assert r.content.lstrip()[: len(magic)] == magic
    assert 'filename="a_b_c.' + fmt in r.headers["content-disposition"]


def test_figure_without_force_names_what_it_shows(client: TestClient) -> None:
    r = client.post("/api/force-curve/figure", json={**_body(sensitivity=None), "fmt": "svg"})
    assert r.status_code == 200
    assert b"Deflection (V)" in r.content or b"Deflection" in r.content


def test_baseline_wave_and_dmt_are_accepted_and_unknown_models_refused(client: TestClient) -> None:
    ok = client.post(
        "/api/force-curve/analyze",
        json=_body(baseline_wave="off", model="dmt", tip_radius_nm=50.0, poisson=0.3),
    )
    assert ok.status_code == 200, ok.text
    assert client.post("/api/force-curve/analyze", json=_body(baseline_wave="x")).status_code == 422


def test_a_figure_name_outside_latin_1_still_downloads(client: TestClient) -> None:
    r = client.post(
        "/api/force-curve/figure",
        json={**_body(), "fmt": "svg", "title": "t", "filename": 'Ω"\r\nx'},
    )
    assert r.status_code == 200, r.text
    disposition = r.headers["content-disposition"]
    assert re.fullmatch(r'attachment; filename="[A-Za-z0-9._-]+\.svg"', disposition)
