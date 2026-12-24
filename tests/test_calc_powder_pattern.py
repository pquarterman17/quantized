"""Computed powder reflections (calc/powder_pattern.py) against textbook values.

The d-spacings are the published room-temperature values of each structure (three
decimals, as any textbook table prints them); the absences are the space-group rules.
Intensities are checked against the kinematic formula written out by hand for bcc iron
and against which lines are known to be the strongest, never against a database.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from _xrd_structures import CORUNDUM, corundum_atoms
from quantized.calc.phase_database import get_phase
from quantized.calc.plane_spacings import plane_spacings
from quantized.calc.powder_pattern import (
    CENTERING_RULES,
    element_symbol,
    hkl_label,
    powder_lines,
    reciprocal_metric,
)
from quantized.calc.xrd_index import phase_reflections, xrd_phase_choices

WL = 1.5406


def _lines(name: str, lo: float = 10, hi: float = 90) -> list[dict]:
    p = get_phase(name)
    return powder_lines(p, p["basis"], wavelength=WL, two_theta_min=lo, two_theta_max=hi)


PUBLISHED = {
    "Silicon": {"(111)": 3.136, "(220)": 1.920, "(311)": 1.638, "(400)": 1.358, "(331)": 1.246},
    "NaCl (halite)": {"(111)": 3.256, "(200)": 2.821, "(220)": 1.994, "(222)": 1.628,
                      "(400)": 1.410, "(420)": 1.261},
    "Iron (BCC)": {"(110)": 2.027, "(200)": 1.433, "(211)": 1.170},
    "SrTiO3": {"(100)": 3.905, "(110)": 2.759, "(111)": 2.253, "(200)": 1.952, "(211)": 1.594,
               "(220)": 1.381},
}  # fmt: skip


@pytest.mark.parametrize("name", sorted(PUBLISHED))
def test_d_spacings_match_published_values(name: str) -> None:
    got = {r["label"]: r["d"] for r in _lines(name)}
    for label, d in PUBLISHED[name].items():
        assert got[label] == pytest.approx(d, abs=0.003), label


def test_corundum_d_spacings_absences_and_strongest_lines() -> None:
    rows = powder_lines(CORUNDUM, corundum_atoms(), wavelength=WL, two_theta_min=20,
                        two_theta_max=70)  # fmt: skip
    got = {r["label"]: r for r in rows}
    published = {"(012)": 3.479, "(104)": 2.551, "(110)": 2.379, "(006)": 2.165, "(113)": 2.085,
                 "(024)": 1.740, "(116)": 1.601, "(214)": 1.404, "(300)": 1.374}  # fmt: skip
    for label, d in published.items():
        assert got[label]["d"] == pytest.approx(d, abs=0.003), label
    # R obverse and the c-glide: (101), (003) and (0 0 9) are absent.
    assert not {"(101)", "(003)", "(102)", "(009)", "(111)"} & set(got)
    top = sorted(rows, key=lambda r: -r["intensity"])[:3]
    assert {r["label"] for r in top} == {"(104)", "(113)", "(116)"}


@pytest.mark.parametrize(
    "name,rule",
    [
        # diamond: all odd, or all even with h+k+l = 4n
        ("Silicon", lambda h, k, m: h % 2 == k % 2 == m % 2 and (h % 2 or (h + k + m) % 4 == 0)),
        ("NaCl (halite)", lambda h, k, m: h % 2 == k % 2 == m % 2),
        ("Iron (BCC)", lambda h, k, m: (h + k + m) % 2 == 0),
        ("SrTiO3", lambda h, k, m: True),
    ],
)  # fmt: skip
def test_systematic_absences(name: str, rule) -> None:
    p = get_phase(name)
    everything = plane_spacings(p["a"], max_hkl=6, lambda_=WL)
    allowed_d = {
        round(d, 6)
        for hkl, d in zip(everything["hkl"], everything["d"], strict=True)
        if rule(*hkl) and 10 <= 2 * math.degrees(math.asin(min(1, WL / 2 / d))) <= 90
    }
    # A d shared by an allowed and a forbidden index is allowed: compare the d sets.
    assert {round(r["d"], 6) for r in _lines(name)} == allowed_d


def test_positions_and_multiplicities_equal_the_golden_verified_enumeration() -> None:
    n = 0
    for choice in xrd_phase_choices():
        p = get_phase(choice["name"])
        if not p["basis"]:
            continue
        n += 1
        old = phase_reflections(choice["name"], two_theta_min=10, two_theta_max=90)["reflections"]
        new = _lines(choice["name"])
        assert [r["multiplicity"] for r in new] == [r["multiplicity"] for r in old]
        assert [r["two_theta"] for r in new] == pytest.approx([r["two_theta"] for r in old])
    assert n > 30


def test_iron_intensity_ratio_is_the_kinematic_formula() -> None:
    """I(200) / I(110) = (6 / 12) |f(200)/f(110)|^2 LP(200)/LP(110), F = 2f for both."""
    import periodictable
    from periodictable.cromermann import fxrayatstol

    rows = {r["label"]: r for r in _lines("Iron (BCC)")}
    f1, f2 = periodictable.Fe.xray.scattering_factors(wavelength=WL)

    def one(d: float, mult: int) -> float:
        th = math.asin(WL / 2 / d)
        f = complex(float(fxrayatstol("Fe", 1 / (2 * d))) + float(f1) - 26, float(f2))
        lp = (1 + math.cos(2 * th) ** 2) / (math.sin(th) ** 2 * math.cos(th))
        return mult * abs(f) ** 2 * lp

    a = 2.8665
    want = one(a / 2, 6) / one(a / math.sqrt(2), 12)
    got = rows["(200)"]["intensity"] / rows["(110)"]["intensity"]
    assert got == pytest.approx(want, rel=1e-6)


def test_weak_rock_salt_line_follows_the_difference_of_the_scatterers() -> None:
    rows = {r["label"]: r["intensity"] for r in _lines("NaCl (halite)")}
    assert rows["(200)"] == 100.0  # sum of the scatterers
    assert 0 < rows["(111)"] < 15 < rows["(220)"]  # difference


def test_equal_d_lines_are_one_line_but_keep_their_plane_families() -> None:
    row = next(r for r in _lines("InAs") if r["multiplicity"] == 32)  # (511) + (333)
    assert {(o["order"], o["label"]) for o in row["orders"]} == {(1, "(511)"), (3, "(333)")}
    assert all(o["d0"] == pytest.approx(o["order"] * row["d"]) for o in row["orders"])


def test_march_dollase_is_off_by_default_and_raises_the_oriented_family() -> None:
    p = get_phase("ZnO (wurtzite)")
    args = {"wavelength": WL, "two_theta_min": 30, "two_theta_max": 40}
    plain = {r["label"]: r["intensity"] for r in powder_lines(p, p["basis"], **args)}
    same = {r["label"]: r["intensity"] for r in powder_lines(p, p["basis"], march_r=1.0, **args)}
    flat = {r["label"]: r["intensity"] for r in powder_lines(p, p["basis"], march_r=0.4, **args)}
    assert plain == same and max(plain, key=plain.__getitem__) == "(101)"
    assert max(flat, key=flat.__getitem__) == "(002)"


def test_anomalous_scattering_weakens_iron_at_copper_radiation() -> None:
    """Cu K-alpha is just above the Fe K edge: f' is negative, so Fe-Al contrast drops."""
    b2 = [["Fe", 0, 0, 0], ["Al", 0.5, 0.5, 0.5]]
    cell = {"a": 2.909, "b": 2.909, "c": 2.909}

    def superlattice(wl: float) -> float:
        rows = powder_lines(cell, b2, wavelength=wl, two_theta_min=5, two_theta_max=80)
        by = {r["label"]: r["intensity"] for r in rows}
        return by["(100)"] / by["(110)"]

    assert superlattice(1.5406) < superlattice(0.7093)


def test_occupancy_scales_the_scatterer() -> None:
    cell = {"a": 4.0, "b": 4.0, "c": 4.0}
    full = [["Cu", 0, 0, 0], ["Cu", 0.5, 0.5, 0.5]]
    half = [["Cu", 0, 0, 0, 1.0], ["Cu", 0.5, 0.5, 0.5, 0.5]]
    args = {"wavelength": WL, "two_theta_min": 15, "two_theta_max": 60}
    assert "(100)" not in {r["label"] for r in powder_lines(cell, full, **args)}
    assert "(100)" in {r["label"] for r in powder_lines(cell, half, **args)}


def test_a_cell_without_atoms_gives_positions_only() -> None:
    rows = powder_lines({"a": 4, "b": 4, "c": 4}, wavelength=WL, two_theta_min=10,
                        two_theta_max=60, rule=CENTERING_RULES["I"])  # fmt: skip
    assert [r["label"] for r in rows] == ["(110)", "(200)", "(211)"]
    assert all(r["intensity"] is None for r in rows)


def test_general_cell_agrees_with_the_triclinic_enumeration() -> None:
    cell = {"a": 4.1, "b": 5.2, "c": 6.3, "alpha": 81.0, "beta": 95.0, "gamma": 103.0}
    rows = powder_lines(cell, wavelength=WL, two_theta_min=10, two_theta_max=50)
    ref = plane_spacings(4.1, b=5.2, c=6.3, alpha=81, beta=95, gamma=103, max_hkl=7, lambda_=WL)
    want = sorted(t for t in ref["two_theta"] if not math.isnan(t) and 10 <= t <= 50)
    assert [r["two_theta"] for r in rows] == pytest.approx(want)


def test_labels_and_symbols() -> None:
    assert hkl_label([1, 1, 1]) == "(111)" and hkl_label([1, 0, 10]) == "(1 0 10)"
    assert hkl_label([-1, 1, 1]) == "(-1 1 1)"
    assert [element_symbol(s) for s in ("Sr2+", "O2-", "D", "fe", "Al3+")] == [
        "Sr", "O", "H", "Fe", "Al"]  # fmt: skip
    with pytest.raises(ValueError, match="atom symbol"):
        element_symbol("Xx9")


@pytest.mark.parametrize(
    "cell,kw,msg",
    [
        ({"a": -1, "b": 1, "c": 1}, {}, "positive"),
        ({"a": 4, "b": 4, "c": 4, "alpha": 10, "beta": 170, "gamma": 90}, {}, "no possible"),
        ({"a": 400, "b": 400, "c": 400}, {}, "too large"),
        ({"a": 4, "b": 4, "c": 4}, {"wavelength": float("nan")}, "wavelength"),
        ({"a": 4, "b": 4, "c": 4}, {"two_theta_min": 60}, "2theta range"),
        ({"a": 4, "b": 4, "c": 4}, {"march_r": 0}, "March"),
        ({"a": 4, "b": 4, "c": 4}, {"atoms": [["Cu", float("nan"), 0, 0]]}, "position"),
    ],
)
def test_refusals(cell: dict, kw: dict, msg: str) -> None:
    args = {"wavelength": WL, "two_theta_min": 10, "two_theta_max": 60, **kw}
    with pytest.raises(ValueError, match=msg):
        powder_lines(cell, args.pop("atoms", ()), **args)


def test_no_reflection_in_range_is_empty() -> None:
    assert powder_lines({"a": 3, "b": 3, "c": 3}, wavelength=WL, two_theta_min=1,
                        two_theta_max=5) == []  # fmt: skip


def test_reciprocal_metric_is_the_inverse_of_the_direct_metric() -> None:
    g = np.linalg.inv(reciprocal_metric({"a": 3, "b": 4, "c": 5, "gamma": 120}))
    assert g[0, 0] == pytest.approx(9) and g[0, 1] == pytest.approx(3 * 4 * -0.5)
