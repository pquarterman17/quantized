"""BUG-044: which columns a mass / volume normalisation applies to."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pytest

from quantized.calc.corrections import apply_corrections
from quantized.datastruct import DataStruct
from quantized.recipe_run import parse_recipe, run_recipe

_UNITS = ["emu", "K", "Oe", "s", "deg", "emu/g", "A·m²", "memu", "", "", "emu"]
_LABELS = ["Moment", "Temperature", "Field", "Time", "Angle", "M per g", "m SI", "m small",
           "Magnetization", "Voltage", "Moment Std. Err."]
_V = np.arange(1.0, 1.0 + 2 * len(_UNITS)).reshape(2, len(_UNITS))
_ERR = [{"channel": 10, "target": 0, "axis": "y", "side": "both"}]


def _data() -> DataStruct:
    return DataStruct.create([0.0, 1.0], _V.copy(), labels=_LABELS, units=_UNITS, metadata={})


def _apply(**params: Any) -> DataStruct:
    return apply_corrections(_data(), {"isMag": True, **params}, error_bindings=_ERR)


@pytest.mark.parametrize(("target", "key", "per"),
                         [("emu/g", "sampleMass", "g"), ("emu/cm³", "sampleVolume", "cm³")])
def test_default_divides_only_the_moment_columns(target: str, key: str, per: str) -> None:
    out = _apply(momentUnit=target, **{key: 4.0})
    moment = [0, 6, 7, 8, 10]  # emu, A·m², memu, blank "Magnetization", the bound error
    want = _V.copy()
    want[:, moment] /= 4.0
    np.testing.assert_allclose(out.values, want)
    assert list(out.units) == [
        target, "K", "Oe", "s", "deg", "emu/g", f"A·m²/{per}", f"memu/{per}", target, "", target,
    ]


def test_default_si_target_converts_emu_columns_only() -> None:
    out = _apply(momentUnit="A·m²")
    want = _V.copy()
    want[:, [0, 7, 8, 10]] *= 1e-3  # not the column already in A·m²
    np.testing.assert_allclose(out.values, want)


def test_all_is_every_numeric_column() -> None:
    out = _apply(momentUnit="emu/g", sampleMass=4.0, momentColumns="all")
    np.testing.assert_allclose(out.values, _V / 4.0)
    assert out.units[1] == "K/g"


@pytest.mark.parametrize("choice", [None, "all"])
@pytest.mark.parametrize(("target", "word"), [("emu/g", "sample mass"),
                                              ("emu/cm³", "sample volume"),
                                              ("kA/m", "sample volume")])
def test_missing_mass_or_volume_is_said(choice: str | None, target: str, word: str) -> None:
    extra = {"momentColumns": choice} if choice else {}
    with pytest.raises(ValueError, match=word):
        _apply(momentUnit=target, **extra)


def test_no_moment_column_and_a_bad_choice_are_refused() -> None:
    data = DataStruct.create([0.0], [[300.0]], labels=["T"], units=["K"], metadata={})
    with pytest.raises(ValueError, match="no moment column"):
        apply_corrections(data, {"isMag": True, "momentUnit": "emu/g", "sampleMass": 2.0})
    with pytest.raises(ValueError, match="momentColumns"):
        _apply(momentUnit="emu/g", sampleMass=2.0, momentColumns="some")


def _recipe_run(**params: Any):  # type: ignore[no-untyped-def]
    step = {"id": "1", "kind": "correction", "label": "Corr", "code": "c", "enabled": True,
            "params": {"params": {"isMag": True, **params}, "bg": None}}
    recipe = parse_recipe(json.dumps({"version": 1, "name": "r", "steps": [step]}))
    return run_recipe(recipe, _data())


def test_a_saved_correction_replays_as_recorded() -> None:
    run = _recipe_run(momentUnit="emu/g", sampleMass=4.0)
    np.testing.assert_allclose(run.data.values[:, :10], _V[:, :10] / 4.0)  # K and Oe too
    assert not any("applied" in w for w in run.warnings)
    silent = _recipe_run(momentUnit="emu/g")
    np.testing.assert_allclose(silent.data.values, _V)
    assert any("no sampleMass" in w for w in silent.warnings)


@pytest.mark.parametrize(("label", "unit"), [
    ("DC Moment Fixed Ctr", ""), ("Long Moment", ""), ("Magnetic Moment", ""), ("y", "emu (raw)"),
])
def test_other_moment_spellings_are_recognised(label: str, unit: str) -> None:
    data = DataStruct.create([0.0], [[8.0]], labels=[label], units=[unit], metadata={})
    out = apply_corrections(data, {"isMag": True, "momentUnit": "emu/g", "sampleMass": 4.0})
    assert out.values[0, 0] == pytest.approx(2.0)
    assert out.units[0] == "emu/g"


def _mag(labels: list[str], units: list[str], **kw: Any) -> DataStruct:
    data = DataStruct.create([0.0], [[8.0] * len(labels)], labels=labels, units=units, metadata={})
    return apply_corrections(
        data, {"isMag": True, "momentUnit": "emu/g", "sampleMass": 4.0, **kw}
    )


def test_columns_left_unscaled_are_named() -> None:
    out = _mag(
        ["Moment", "Long Scan Std Dev", "AC X'", "Temperature"], ["emu", "", "emu/Oe", "K"]
    )
    np.testing.assert_allclose(out.values[0], [2.0, 8.0, 8.0, 8.0])
    (note,) = out.metadata["correction_notes"]
    assert "'Long Scan Std Dev' (no unit)" in note and "(emu/Oe)" in note
    assert "Temperature" not in note
    assert "correction_notes" not in _mag(["Moment", "T"], ["emu", "K"]).metadata
    bound = apply_corrections(
        DataStruct.create([0.0], [[8.0, 4.0]], labels=["Moment", "Std Dev"], units=["emu", ""],
                          metadata={}),
        {"isMag": True, "momentUnit": "emu/g", "sampleMass": 4.0},
        error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "both"}],
    )
    assert "correction_notes" not in bound.metadata


@pytest.mark.parametrize("label", ["Moment (emu/g)", "Magnetization [kA/m]"])
def test_a_label_already_normalised_is_not_divided_again(label: str) -> None:
    out = _mag(["Moment", label], ["emu", ""])
    np.testing.assert_allclose(out.values[0], [2.0, 8.0])
    assert out.units[1] == "" and label in out.metadata["correction_notes"][0]
    assert _mag(["Moment (emu)"], [""]).values[0, 0] == pytest.approx(2.0)


@pytest.mark.parametrize("target", ["emu/cm\u00b3", "kA/m"])
def test_messages_print_the_unit_readably(target: str) -> None:
    with pytest.raises(ValueError, match=f"'{target}' needs a sample volume"):
        _mag(["Moment"], ["emu"], momentUnit=target)


@pytest.mark.parametrize(("target", "want"), [("emu/g", "emu (raw)/g"), ("A·m²", "1e-3*emu (raw)")])
def test_a_recorded_replay_keeps_the_old_emu_raw_label(target: str, want: str) -> None:
    out = _mag(["m"], ["emu (raw)"], momentColumns="recorded", momentUnit=target)
    assert out.units[0] == want
