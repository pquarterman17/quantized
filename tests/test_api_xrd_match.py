"""POST /api/reductions/xrd-match end to end, and the CIF atoms it consumes."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from _cif_synth import F_CENTERING, cif_text, oh_ops
from quantized.app import create_app
from quantized.calc.phase_database import get_phase
from quantized.calc.powder_pattern import powder_lines

client = TestClient(create_app())
URL = "/api/reductions/xrd-match"
FIXTURE = Path(__file__).parent / "fixtures" / "SrTiO3.cif"


def _body(name: str, **kw: object) -> dict[str, object]:
    p = get_phase(name)
    rows = powder_lines(p, p["basis"], wavelength=1.5406, two_theta_min=20, two_theta_max=90)
    return {
        "peaks": [r["two_theta"] for r in rows], "intensities": [r["intensity"] for r in rows],
        "wavelength": 1.5406, "two_theta_min": 20, "two_theta_max": 90, **kw,
    }  # fmt: skip


def test_a_minimal_request_identifies_the_phase_with_its_evidence() -> None:
    r = client.post(URL, json=_body("SrTiO3"))
    assert r.status_code == 200, r.text
    top = r.json()["phases"][0]
    assert top["name"] == "SrTiO3" and top["confidence"] == "supported"
    assert top["intensity_basis"] == "computed" and top["shift"] == 0
    assert {"label": "(110)", "ref_intensity": 100.0}.items() <= max(
        top["lines"], key=lambda ln: ln["ref_intensity"]
    ).items()


def test_every_option_reaches_the_matcher() -> None:
    body = _body(
        "SrTiO3", shift="displacement", max_shift=0.3, elements=["Sr", "Ti", "O"],
        texture="single_family", substrates=["Si(100)"], exclude_peaks=[0], min_matched=2,
        ka2_wavelength=1.5444,
    )  # fmt: skip
    body["sigmas"] = [None] * len(body["peaks"])  # type: ignore[arg-type]
    out = client.post(URL, json=body).json()
    assert (out["shift_kind"], out["texture"]) == ("displacement", "single_family")
    assert out["excluded"][0]["reason"] == "marked by the user"
    assert out["n_filtered"] > 40  # only the Sr/Ti/O phases (and unreadable formulas) stay
    assert out["phases"][0]["orientation"]


def test_elements_filter_removes_the_phases_that_need_another_element() -> None:
    free = client.post(URL, json=_body("Gold", tolerance=0.3)).json()
    only = client.post(URL, json=_body("Gold", tolerance=0.3, elements=["Au", "Si"])).json()
    assert "Silver" in {c["name"] for c in free["ranked"]}
    assert "Silver" not in {c["name"] for c in only["ranked"]}
    bad = client.post(URL, json=_body("Gold", elements=["Zz"]))
    assert bad.status_code in (400, 422) and "Zz" in bad.text


def _upload(name: str, text: str) -> dict:
    r = client.post("/api/structures/upload", files={"file": (name, text.encode(), "text/plain")})
    assert r.status_code == 200, r.text
    return r.json()


def test_an_uploaded_cif_becomes_a_candidate_with_computed_intensities() -> None:
    """CaF2 as a CIF (asymmetric unit + 192 operators) against the built-in fluorite."""
    text = cif_text(oh_ops(F_CENTERING), ["Ca1 Ca2+ 0 0 0 1", "F1 F1- 0.25 0.25 0.25 1"],
                    "5.4626 5.4626 5.4626 90 90 90")  # fmt: skip
    s = _upload("fluorite.cif", text)
    assert len(s["cell_atoms"]) == 12 and s["cell_atoms_problem"] is None
    structure = {"name": "fluorite.cif", "formula": "CaF2", "cell": s["cell"],
                 "atoms": [{k: a[k] for k in ("symbol", "x", "y", "z", "occupancy")}
                           for a in s["cell_atoms"]]}  # fmt: skip
    out = client.post(URL, json=_body("CaF2 (fluorite)", structures=[structure])).json()
    by = {c["name"]: c for c in out["ranked"]}
    assert by["fluorite.cif"]["fom"] == pytest.approx(by["CaF2 (fluorite)"]["fom"], abs=1e-6)
    assert by["fluorite.cif"]["intensity_basis"] == "computed"
    assert out["phases"][0]["duplicates"] == ["fluorite.cif"] or out["phases"][0][
        "name"] == "fluorite.cif"  # fmt: skip


def test_a_cif_without_operators_keeps_its_cell_and_says_what_is_missing() -> None:
    s = _upload("SrTiO3.cif", FIXTURE.read_text())
    assert s["cell_atoms"] is None and "symmetry operators" in s["cell_atoms_problem"]
    only_cell = {"name": "SrTiO3.cif", "cell": s["cell"], "centering": "P"}
    out = client.post(
        URL, json=_body("SrTiO3", structures=[only_cell], include_builtin=False)
    ).json()
    assert out["phases"][0]["intensity_basis"] == "none"
    assert out["phases"][0]["absences"] == "lattice"


@pytest.mark.parametrize(
    "extra",
    [{"texture": "fibre"}, {"shift": "both"}, {"substrates": ["Nope(1)"]}, {"exclude_peaks": [99]},
     {"sigmas": [0.1]}, {"structures": [{"name": "x", "cell": {"a": 0, "b": 1, "c": 1}}]}],
)  # fmt: skip
def test_bad_options_are_refused(extra: dict) -> None:
    assert client.post(URL, json=_body("Silicon", **extra)).status_code in (400, 422)
