"""Phase identification on synthetic patterns of known content (calc/phase_match.py).

Each pattern is generated from a structure (positions + kinematic intensities), then
degraded: position noise, a zero or displacement error, 15 % intensity scatter, missing
weak lines, impurity peaks, a substrate. The right phase must be found and the wrong ones
must score CLEARLY lower. The generator shares the kinematics with the matcher; what is
under test is the decision. Positions and absences are checked against published values
in test_calc_powder_pattern.py.
"""

from __future__ import annotations

import math
import random
import time
from typing import Any

import pytest

from _xrd_structures import CORUNDUM, corundum_atoms
from quantized.calc import phase_score
from quantized.calc.phase_database import get_phase
from quantized.calc.phase_match import match_phases
from quantized.calc.phase_screen import substrate_lines
from quantized.calc.powder_pattern import powder_lines

WL = 1.5406
Peak = tuple[float, float]


def _powder(
    name: str, *, scale: float = 1000, weakest: float = 2, zero: float = 0, displaced: float = 0,
    seed: int = 1,
) -> list[Peak]:  # fmt: skip
    """(2theta, intensity) of every line of a built-in phase above ``weakest`` percent."""
    p = get_phase(name)
    rng = random.Random(seed)
    rows = powder_lines(p, p["basis"], wavelength=WL, two_theta_min=20, two_theta_max=90)
    return [
        (r["two_theta"] + zero + displaced * math.cos(math.radians(r["two_theta"] / 2))
         + rng.gauss(0, 0.01), scale * r["intensity"] / 100 * rng.uniform(0.85, 1.15))
        for r in rows if r["intensity"] >= weakest
    ]  # fmt: skip


def _orders(d1: float, orders: list[int], scale: float) -> list[Peak]:
    """The orders of one spacing, as a perfectly oriented film shows them."""
    return [(2 * math.degrees(math.asin(n * WL / 2 / d1)), scale / n) for n in orders]


def _match(peaks: list[Peak], **kw: Any) -> dict[str, Any]:
    args: dict[str, Any] = {
        "wavelength": WL, "two_theta_min": 20.0, "two_theta_max": 90.0, "min_matched": 2,
        "intensities": [p[1] for p in peaks], "sigmas": [0.01] * len(peaks),
    }  # fmt: skip
    return match_phases([p[0] for p in peaks], **{**args, **kw})


SINGLE = ["Silicon", "MgO", "Tungsten", "ZnO (wurtzite)", "SrTiO3", "TiO2 rutile",
          "Iron (BCC)", "NaCl (halite)", "BaTiO3"]  # fmt: skip


@pytest.mark.parametrize("name", SINGLE)
def test_single_phase_wins_clearly(name: str) -> None:
    r = _match(_powder(name))
    top, *rest = r["ranked"]
    assert top["name"] == name and top["fom"] > 0.9
    assert rest[0]["fom"] < 0.75 * top["fom"]
    assert [p["name"] for p in r["phases"]] == [name] and r["unexplained"] == []
    assert r["phases"][0]["confidence"] == "supported", r["phases"][0]["reasons"]


def test_gold_and_silver_are_told_apart_only_by_a_tight_window() -> None:
    """Their lines are 0.1-0.2 deg apart: at 0.2 deg tolerance both account for the peaks."""
    loose = _match(_powder("Gold"))["phases"][0]
    assert loose["name"] == "Gold" and loose["alternatives"] == ["Silver"]
    assert loose["confidence"] == "ambiguous"
    tight = _match(_powder("Gold"), tolerance=0.05)["phases"][0]
    assert tight["name"] == "Gold" and tight["confidence"] == "supported", tight["reasons"]


def test_two_phase_mixture_with_a_minority_phase() -> None:
    r = _match(_powder("SrTiO3") + _powder("Gold", scale=150, weakest=10, seed=2))
    assert [p["name"] for p in r["phases"]] == ["SrTiO3", "Gold"]
    assert r["phases"][0]["confidence"] == "supported"
    assert r["phases"][1]["alternatives"] == ["Silver"]  # see the gold/silver test above
    first = {m["peak_index"] for m in r["phases"][0]["matches"]}
    assert not first & {m["peak_index"] for m in r["phases"][1]["matches"]}


def test_zero_shift_is_recovered_only_when_asked_for() -> None:
    peaks = _powder("MgO", zero=0.3)
    assert _match(peaks)["phases"] == []  # outside the 0.2 deg window
    r = _match(peaks, shift="zero", max_shift=0.5)
    assert r["phases"][0]["name"] == "MgO"
    assert r["phases"][0]["shift"] == pytest.approx(0.3, abs=0.02)
    assert r["ranked"][1]["fom"] < 0.5 * r["ranked"][0]["fom"]


def test_sample_displacement_is_recovered() -> None:
    r = _match(_powder("Silicon", displaced=-0.25), shift="displacement", max_shift=0.5)
    assert r["phases"][0]["name"] == "Silicon"
    assert r["phases"][0]["shift"] == pytest.approx(-0.25, abs=0.02)


def test_the_first_phase_sets_the_shift_of_the_later_ones() -> None:
    peaks = _powder("Silicon", zero=0.15) + _powder("Tungsten", scale=600, zero=0.15, seed=3)
    r = _match(peaks, shift="zero")
    assert [p["name"] for p in r["phases"]] == ["Silicon", "Tungsten"]
    assert r["phases"][1]["shift"] == r["phases"][0]["shift"] == pytest.approx(0.15, abs=0.02)


def test_two_lines_never_get_a_shift() -> None:
    """One free parameter fits two lines too easily: below three lines the shift is zero."""
    pat = {"name": "P", "lines": [{"two_theta": 30}, {"two_theta": 50}]}
    r = _match([(30.15, 1), (50.15, 1)], patterns=[pat], include_builtin=False, shift="zero")
    assert r["ranked"][0]["shift"] == 0.0


def test_missing_weak_lines_cost_nothing_and_missing_strong_ones_do() -> None:
    peaks = _powder("ZnO (wurtzite)")
    strong_only = _powder("ZnO (wurtzite)", weakest=10)
    assert len(strong_only) < len(peaks)
    full, partial = _match(peaks)["ranked"][0], _match(strong_only)["ranked"][0]
    assert partial["name"] == "ZnO (wurtzite)" and partial["f_ref"] == pytest.approx(1, abs=0.05)
    beheaded = sorted(peaks, key=lambda p: -p[1])[1:]  # its strongest line is not there
    r = _match(beheaded)["ranked"][0]
    assert r["fom"] < full["fom"] - 0.08
    assert r["missing_strong"][0]["label"] == "(101)"


def test_an_impurity_peak_stays_unexplained() -> None:
    r = _match(_powder("Silicon") + [(33.3, 80.0)])
    assert [p["name"] for p in r["phases"]] == ["Silicon"]
    assert [u["two_theta"] for u in r["unexplained"]] == [33.3]


def test_one_peak_cannot_discriminate() -> None:
    r = _match([(44.67, 100.0)])
    assert r["phases"] == [] and len(r["ranked"]) > 1  # several phases have a line there
    forced = _match([(44.67, 100.0)], min_matched=1)["phases"][0]
    assert forced["confidence"] == "cannot_discriminate"


FILM = _orders(4.153, [1, 2, 3], 900)  # PbTiO3 c
SUBSTRATE = _orders(3.905, [1, 2, 3], 1e6)  # SrTiO3


def test_oriented_film_on_a_substrate() -> None:
    k_beta = (2 * math.degrees(math.asin(1.39225 / 3.905)), 3000.0)
    r = _match([*FILM, *SUBSTRATE, k_beta], texture="single_family", substrates=["SrTiO3(100)"])
    top = r["phases"][0]
    assert top["name"] == "PbTiO3" and top["orientation"] == "(001)"
    assert [m["label"] for m in top["matches"]] == ["(001)", "(002)", "(003)"]
    # One spacing: never better than tentative, and the reason says which planes.
    assert top["confidence"] in ("tentative", "ambiguous")
    assert any("(001) only" in reason for reason in top["reasons"])
    # LaB6 (a = 4.157) has nearly the same spacing: named, not hidden.
    assert "LaB6 (standard)" in top["alternatives"]
    unrelated = [c["fom"] for c in r["ranked"] if c["name"] not in (top["name"], "LaB6 (standard)")]
    assert max(unrelated) < 0.5 * top["fom"]
    reasons = [e["reason"] for e in sorted(r["excluded"], key=lambda e: e["two_theta"])]
    assert reasons == ["substrate SrTiO3 (100)", "substrate SrTiO3 (200), Cu Kβ",
                       "substrate SrTiO3 (200)", "substrate SrTiO3 (300)"]  # fmt: skip


def test_powder_mode_does_not_confirm_the_oriented_film() -> None:
    top = _match(FILM, two_theta_min=20)["ranked"][0]
    assert top["fom"] < 0.5  # the (hkl) of a powder are missing


def test_film_peak_beside_a_substrate_peak_is_still_scored() -> None:
    """La0.7Sr0.3MnO3 (a = 3.876) on SrTiO3: 22.92 against 22.75 deg, inside one window."""
    film = _orders(3.876, [1, 2, 3], 900)
    r = _match([*film, *SUBSTRATE], texture="single_family", substrates=["SrTiO3(100)"])
    assert r["n_peaks"] == 3 and len(r["excluded"]) == 3
    assert r["phases"][0]["name"] == "La0.7Sr0.3MnO3"


def test_a_film_hidden_by_the_substrate_says_so() -> None:
    pat = {"name": "twin", "lines": [
        {"two_theta": t, "intensity": i, "label": lab} for (t, _), i, lab in
        zip([*SUBSTRATE, (32.4, 1), (57.8, 1), (67.8, 1)], (5, 50, 15, 100, 40, 25),
            ("(100)", "(200)", "(300)", "(110)", "(211)", "(220)"), strict=True)]}  # fmt: skip
    r = _match([*SUBSTRATE, (32.4, 100.0), (57.8, 40.0), (67.8, 25.0)], patterns=[pat],
               include_builtin=False, substrates=["SrTiO3(100)"])  # fmt: skip
    top = r["phases"][0]
    assert top["n_hidden"] == 2 and top["n_strong_observed"] == 3  # (100) is below 10 %
    assert any("could not be checked" in reason for reason in top["reasons"])


def test_ka2_copies_are_set_aside_only_with_the_right_ratio() -> None:
    from quantized.calc.peak_ka2 import Ka2Spec, ka2_center

    base = _powder("Silicon", weakest=5)
    copy = ka2_center(base[3][0], Ka2Spec(WL, 1.5444))
    doublet = [*base, (copy, 0.5 * base[3][1])]
    r = _match(doublet, ka2_wavelength=1.5444)
    assert [e["two_theta"] for e in r["excluded"]] == [copy] and r["unexplained"] == []
    lattice = [*base, (copy, 3 * base[3][1])]  # taller than its "parent": a real peak
    assert _match(lattice, ka2_wavelength=1.5444)["excluded"] == []


def test_isostructural_neighbours_are_reported_as_ambiguous() -> None:
    twins = [
        {"name": n, "formula": f, "cell": {"a": a, "b": a, "c": a},
         "atoms": get_phase("SrTiO3")["basis"]}
        for n, f, a in (("A", "SrTiO3", 3.905), ("B", "SrTi0.9Nb0.1O3", 3.9055))
    ]  # fmt: skip
    r = _match(_powder("SrTiO3"), structures=twins, include_builtin=False)
    top = r["phases"][0]
    assert top["confidence"] == "ambiguous" and {top["name"], *top["ties"]} == {"A", "B"}
    assert len(r["phases"]) == 1  # the twin is not proposed as a second phase


def test_a_rival_let_in_by_the_window_comes_with_the_way_out() -> None:
    """Three gold peaks at 0.3 deg also fit silver (0.2 % larger cell); at 0.08 deg they do not."""
    peaks = _powder("Gold")[:3]
    loose = _match(peaks, two_theta_max=70.0, tolerance=0.3)["phases"][0]
    assert loose["name"] == "Gold" and "Silver" in loose["alternatives"]
    assert any("smaller tolerance" in reason for reason in loose["reasons"])
    tight = _match(peaks, two_theta_max=70.0, tolerance=0.08)["phases"][0]
    assert tight["name"] == "Gold" and tight["alternatives"] == []


def test_the_same_compound_twice_is_a_duplicate_not_an_ambiguity() -> None:
    mine = {"name": "my.cif", "formula": "Sr Ti O3", "cell": {"a": 3.905, "b": 3.905, "c": 3.905},
            "atoms": get_phase("SrTiO3")["basis"]}  # fmt: skip
    top = _match(_powder("SrTiO3"), structures=[mine])["phases"][0]
    assert {top["name"], *top["duplicates"]} == {"SrTiO3", "my.cif"}
    assert top["alternatives"] == [] and top["confidence"] == "supported"


def test_a_supplied_structure_brings_the_intensities_a_basisless_phase_lacks() -> None:
    rows = powder_lines(CORUNDUM, corundum_atoms(), wavelength=WL, two_theta_min=20,
                        two_theta_max=90)  # fmt: skip
    peaks = [(r["two_theta"], r["intensity"]) for r in rows if r["intensity"] >= 5]
    cif = {"name": "sapphire.cif", "formula": "Al2O3", "cell": CORUNDUM, "atoms": corundum_atoms()}
    r = _match(peaks, structures=[cif])
    by = {c["name"]: c for c in r["ranked"]}
    assert r["ranked"][0]["name"] == "sapphire.cif"
    assert by["sapphire.cif"]["f_ref"] > by["Sapphire (Al2O3)"]["f_ref"]
    assert by["Sapphire (Al2O3)"]["intensity_basis"] == "none"


def test_wide_position_error_widens_the_window_up_to_three_tolerances() -> None:
    pat = {"name": "P", "lines": [{"two_theta": 40.0}]}
    args = {"patterns": [pat], "include_builtin": False, "min_matched": 1}

    def hit(delta: float, sigma: float | None) -> bool:
        return bool(_match([(40.0 + delta, 1.0)], sigmas=[sigma], **args)["phases"])

    assert hit(0.19, None) and not hit(0.25, None)
    assert hit(0.25, 0.1) and not hit(0.61, 50.0)


# -- properties ---------------------------------------------------------------------


def _summary(r: dict[str, Any], tts: list[float]) -> Any:
    return (
        [(c["name"], round(c["fom"], 12)) for c in r["ranked"]],
        [(p["name"], p["confidence"], sorted(tts[m["peak_index"]] for m in p["matches"]))
         for p in r["phases"]],
        sorted(u["two_theta"] for u in r["unexplained"]),
    )  # fmt: skip


@pytest.mark.parametrize("texture", ["powder", "single_family"])
def test_the_order_of_the_peaks_does_not_matter(texture: str) -> None:
    peaks = _powder("Silicon") + _powder("Tungsten", seed=5) + [(33.3, 80.0), (33.35, 80.0)]
    want = None
    for seed in range(5):
        shuffled = random.Random(seed).sample(peaks, len(peaks))
        got = _summary(_match(shuffled, shift="zero", texture=texture), [p[0] for p in shuffled])
        want = want or got
        assert got == want


def test_an_unrelated_candidate_changes_no_score() -> None:
    peaks = _powder("Silicon") + [(33.3, 80.0)]
    far = {"name": "far", "lines": [{"two_theta": 21.0, "intensity": 100}]}
    a, b = _match(peaks), _match(peaks, patterns=[far])
    tts = [p[0] for p in peaks]
    assert _summary(a, tts) == _summary(b, tts)


def test_same_input_same_answer() -> None:
    peaks = _powder("SrTiO3") + _powder("Gold", seed=2)
    assert _match(peaks, shift="zero") == _match(peaks, shift="zero")


def test_random_peaks_support_no_phase() -> None:
    """Uniformly random patterns: whatever is listed must not be called supported."""
    for seed in range(40):
        rng = random.Random(seed)
        peaks = [(rng.uniform(20, 90), rng.uniform(10, 1000)) for _ in range(10)]
        for p in _match(peaks)["phases"]:
            assert p["confidence"] != "supported", (seed, p["name"], p["fom"])


def test_hundreds_of_candidates_stay_fast() -> None:
    pats = [
        {"name": f"P{i}", "lines": [
            {"two_theta": 21 + (i * 7.3 + j * 3.7) % 68, "intensity": 50} for j in range(25)]}
        for i in range(400)
    ]  # fmt: skip
    peaks = _powder("Silicon") + _powder("Tungsten", seed=2) + _powder("MgO", seed=3)
    _match(peaks)  # the built-in table is computed once per wavelength and range
    t0 = time.perf_counter()
    r = _match(peaks, patterns=pats, shift="zero")
    elapsed = time.perf_counter() - t0
    assert r["n_searched"] > 440 and r["phases"][0]["name"] == "Silicon"
    assert elapsed < 5.0  # loose backstop (about 0.1 s here)


# -- the pieces -----------------------------------------------------------------------


def test_substrate_lines_are_the_surface_orders_the_centering_allows() -> None:
    assert [r["label"] for r in substrate_lines("Al2O3(0001)", WL, 10, 100)] == [
        "Al2O3 (003)", "Al2O3 (006)", "Al2O3 (009)", "Al2O3 (0 0 12)"]  # fmt: skip
    assert substrate_lines("SiO2/Si", WL, 10, 100) == []  # amorphous
    a_plane = substrate_lines("Al2O3(11-20)", WL, 30, 45)
    assert a_plane[0]["two_theta"] == pytest.approx(37.8, abs=0.1)


def test_every_built_in_phase_is_searched() -> None:
    r = _match(_powder("Silicon"))
    assert r["n_searched"] == 52 and r["skipped"] == []


def test_patterns_without_hkl_are_named_as_skipped_in_the_oriented_mode() -> None:
    pat = {"name": "no labels", "lines": [{"two_theta": 30.0}]}
    r = _match([(30.0, 1.0)], patterns=[pat], include_builtin=False, texture="single_family")
    assert r["ranked"] == [] and "hkl" in r["skipped"][0]["reason"]


@pytest.mark.parametrize(
    "kw,msg",
    [
        ({"sigmas": [0.1]}, "one value per peak"),
        ({"sigmas": [0.1, -1.0]}, "non-negative"),
        ({"shift": "both"}, "shift must be"),
        ({"max_shift": 9.0}, "max_shift"),
        ({"texture": "fibre"}, "texture must be"),
        ({"substrates": ["Unobtainium(100)"]}, "Unknown substrate"),
        ({"exclude_peaks": [7]}, "not in the peak list"),
        ({"min_matched": 0}, "min_matched"),
        ({"ka2_wavelength": 1.2}, "K-alpha2"),
        ({"structures": [{"name": "x", "cell": {"a": 0, "b": 1, "c": 1}}]}, "structure 'x'"),
    ],
)
def test_refusals(kw: dict[str, Any], msg: str) -> None:
    with pytest.raises(ValueError, match=msg):
        _match([(30.0, 1.0), (40.0, 1.0)], **kw)


def test_all_peaks_set_aside_gives_an_empty_answer_not_an_error() -> None:
    r = _match(SUBSTRATE, substrates=["SrTiO3(100)"])
    assert r["phases"] == [] and r["ranked"] == [] and r["n_peaks"] == 0


@pytest.mark.parametrize(
    "true,rival,offset",
    [("Gold", "Silver", -0.12), ("Gold", "Silver", -0.15), ("Gold", "Silver", -0.18),
     ("Silver", "Gold", 0.15)],
)  # fmt: skip
def test_a_calibration_offset_inside_the_window_cannot_hide_the_rival(
    true: str, rival: str, offset: float
) -> None:
    """The offset puts the isostructural neighbour closer to the peaks than the truth."""
    top = _match(_powder(true, zero=offset))["phases"][0]
    assert {true, rival} <= {top["name"], *top["alternatives"]}
    assert top["confidence"] == "ambiguous"


@pytest.mark.parametrize(
    "name,first,second,families",
    [("Gold", 4.0782 / math.sqrt(3), 4.0782 / 2, {"(111)", "(100)"}),
     ("SrTiO3", 3.905, 3.905 / math.sqrt(2), {"(100)", "(110)"})],
)  # fmt: skip
def test_a_second_orientation_of_one_phase_is_assigned_to_it(
    name: str, first: float, second: float, families: set[str]
) -> None:
    peaks = _orders(first, [1, 2], 1000) + _orders(second, [1, 2], 300)
    r = _match(peaks, texture="single_family", two_theta_max=110.0, sigmas=None)
    assert [p["name"] for p in r["phases"]] == [name, name]
    assert {p["orientation"] for p in r["phases"]} == families
    assert r["unexplained"] == []


def test_a_rival_is_found_in_a_family_it_does_not_score_best_with() -> None:
    """Cr (110) and Au (100) share a spacing; gold scores best with its (111) peaks."""
    peaks = _orders(4.0786 / math.sqrt(3), [1, 2], 1000) + _orders(4.0786 / 2, [1, 2], 300)
    r = _match(peaks, texture="single_family", two_theta_max=110.0)
    by = {p["name"]: p for p in r["phases"]}
    assert set(by) == {"Chromium", "Gold"}
    assert "Gold" in by["Chromium"]["alternatives"]
    assert by["Chromium"]["confidence"] == "ambiguous"


@pytest.mark.parametrize(
    "name,labels",
    [("YSZ(100)", ["YSZ (200)", "YSZ (400)"]),
     ("MgAl2O4(100)", [f"MgAl2O4 ({n}00)" for n in (2, 4, 6, 8)]),
     ("LSAT(100)", [f"LSAT ({n}00)" for n in (1, 2, 3)])],
)  # fmt: skip
def test_substrates_without_a_database_twin_keep_their_own_centering(
    name: str, labels: list[str]
) -> None:
    assert [r["label"] for r in substrate_lines(name, WL, 10, 100)] == labels


def test_a_film_peak_is_not_set_aside_as_a_forbidden_substrate_order() -> None:
    """Hematite (104) at 33.15 deg is where a primitive MgAl2O4 would have put (300)."""
    pat = {"name": "film", "lines": [{"two_theta": 33.15, "intensity": 100}]}
    r = _match([(33.15, 100.0), (44.82, 1e5)], patterns=[pat], include_builtin=False,
               substrates=["MgAl2O4(100)"], min_matched=1)  # fmt: skip
    assert [e["two_theta"] for e in r["excluded"]] == [44.82]
    assert [p["name"] for p in r["phases"]] == ["film"]


def test_a_substrate_of_unknown_centering_is_refused_not_guessed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("quantized.calc.phase_screen._CENTERING", {})
    with pytest.raises(ValueError, match="centering is unknown"):
        substrate_lines("YSZ(100)", WL, 10, 100)


def test_a_polymorph_with_the_same_formula_is_a_rival_not_a_duplicate() -> None:
    """Zincblende GaN (111) and wurtzite (001) share a spacing and a formula only."""
    atoms = [["Ga", x, y, z, 1] for x, y, z in ((0, 0, 0), (0, .5, .5), (.5, 0, .5), (.5, .5, 0))]
    atoms += [["N", x + .25, y + .25, z + .25, 1] for _e, x, y, z, _o in atoms]
    zb = {"name": "zb.cif", "formula": "Ga N", "cell": {"a": 4.5, "b": 4.5, "c": 4.5},
          "atoms": atoms}  # fmt: skip
    r = _match([(34.52, 100.0), (72.80, 10.0)], structures=[zb], texture="single_family",
               sigmas=None)  # fmt: skip
    top = r["phases"][0]
    assert {"zb.cif", "GaN (wurtzite)"} <= {top["name"], *top["alternatives"]}
    assert top["duplicates"] == [] and top["confidence"] == "ambiguous"


def _labelled_library(n: int, lines: int) -> list[dict[str, Any]]:
    """Patterns whose every line is its own plane family (the costly case)."""
    return [
        {"name": f"L{i}", "lines": [
            {"two_theta": 20.5 + (i * 0.37 + j * 0.031) % 69, "intensity": 50,
             "label": f"({1 + j % 97} {1 + j // 97} 1)"} for j in range(lines)]}
        for i in range(n)
    ]  # fmt: skip


@pytest.mark.parametrize("shift", ["none", "zero"])
def test_textured_work_is_bounded_and_the_limit_is_said(
    monkeypatch: pytest.MonkeyPatch, shift: str
) -> None:
    """Counts families scored (not seconds): 25 x 2000 one-line families, 200 peaks."""
    calls = [0]
    real = phase_score._score_lines

    def counted(*args: Any) -> Any:
        calls[0] += 1
        return real(*args)

    monkeypatch.setattr(phase_score, "_score_lines", counted)
    peaks = [(20.2 + 0.34 * i, 100.0) for i in range(200)]
    r = _match(peaks, patterns=_labelled_library(25, 2000), include_builtin=False,
               texture="single_family", shift=shift, max_phases=3)  # fmt: skip
    assert 0 < calls[0] <= 3 * 25 * phase_score.family_cap(25)
    assert len(r["notes"]) == 1 and "plane families" in r["notes"][0]


def test_the_family_limit_is_not_reached_by_the_built_in_phases(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    peaks = _powder("Silicon") + _powder("Gold", seed=2)
    r = _match(peaks, texture="single_family", shift="zero")
    assert r["notes"] == []
    # ... and leaving out families that cannot matter changes nothing.
    monkeypatch.setattr(phase_score, "_FAMILY_RELEVANT", 0.0)
    assert _match(peaks, texture="single_family", shift="zero") == r
