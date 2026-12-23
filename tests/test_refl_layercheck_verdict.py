"""The three states, their cuts, and the claims a check must not make."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.refl_layercheck_stats import changed_values, error_scale, information
from quantized.calc.refl_layercheck_verdict import CUTS, decide


def test_three_states_and_never_there_is_no_layer() -> None:
    cut = CUTS["quick"]
    ok = dict(judge=True, refit_ok=True, what="layer 2")
    up = decide(cut["support"] + 0.1, "quick", **ok)
    down = decide(-cut["without"] * 3 - 0.1, "quick", n_values=3, **ok)
    mid = decide(0.0, "quick", **ok)
    assert (up["state"], down["state"], mid["state"]) == ("supported", "better_without",
                                                         "cannot_tell")
    for v in (up, down, mid):
        assert "no layer" not in v["message"].lower() and "not there" not in v["message"].lower()
    assert "may still be there" in down["message"]
    # the margin is per free value: 1.7 nats is enough for one value, not for three
    assert decide(-2.0, "quick", n_values=1, **ok)["state"] == "better_without"
    assert decide(-2.0, "quick", n_values=3, **ok)["state"] == "cannot_tell"
    assert decide(-1.0, "quick", n_values=0, **ok)["state"] == "cannot_tell"


def test_the_verdict_speaks_to_the_user_in_short_sentences() -> None:
    up = decide(8.0, "quick", judge=True, refit_ok=True, what="Nickel oxide")
    assert up["message"].startswith("Your data support Nickel oxide")
    down = decide(-8.0, "quick", judge=True, refit_ok=True, what="Nickel oxide", n_values=1)
    assert down["message"].startswith("Your data don't need Nickel oxide")
    none = decide(0.0, "quick", judge=True, refit_ok=True, what="Nickel oxide")
    assert none["message"] == "Your data can't tell whether Nickel oxide is needed."


def test_a_poor_refit_and_hopeless_errors_cannot_fake_a_claim() -> None:
    big = 50.0
    assert decide(big, "quick", judge=True, refit_ok=False, what="x")["state"] == "cannot_tell"
    assert decide(-big, "quick", judge=True, refit_ok=False, what="x", n_values=1
                  )["state"] == "better_without"  # a poor refit only ever favours the part
    bad = decide(big, "quick", judge=False, refit_ok=True, what="x", reason="dR is wrong")
    assert bad["state"] == "cannot_tell" and "dR is wrong" in bad["message"]


def test_the_error_scale_is_given_rescaled_or_not_judged() -> None:
    assert error_scale(88.0, 100, 10, "dr")["form"] == "given"
    mid = error_scale(144.0, 100, 10, "dr")
    assert mid["form"] == "marginal" and mid["judge"] and "error scale" in mid["note"]
    far = error_scale(900.0, 100, 10, "dr")
    assert not far["judge"] and "wrong by too much" in far["note"]
    # the limit the screen uses, sent with every answer
    assert far["judge_range"] == [0.33, 3.0] and mid["judge_range"] == far["judge_range"]
    low = error_scale(9.0, 100, 10, "dr")
    assert not low["judge"]
    log = error_scale(0.4, 100, 10, "log")
    assert log["form"] == "marginal" and log["judge"] and "equal" in log["note"]


def test_information_criteria_and_the_changed_values() -> None:
    n = 100
    info = information(100.0, 8, 130.0, 5, n, "given")
    assert info["delta_deviance"] == pytest.approx(30.0)
    assert info["delta_bic"] == pytest.approx(30.0 - 3 * np.log(n))
    aicc_f = 100.0 + 16 + 2 * 8 * 9 / (n - 9)
    aicc_r = 130.0 + 10 + 2 * 5 * 6 / (n - 6)
    assert info["delta_aicc"] == pytest.approx(aicc_r - aicc_f)
    # the marginal form is n ln chi2 on both: a common scale cancels
    a = information(100.0, 8, 130.0, 5, n, "marginal")
    b = information(200.0, 8, 260.0, 5, n, "marginal")
    assert a["delta_deviance"] == pytest.approx(b["delta_deviance"])
    full = {"parameters": [{"name": "L1.thickness", "vary": True, "value": 300.0, "stderr": 2.0},
                           {"name": "L3.sld", "vary": True, "value": 5e-6, "stderr": 1e-7}]}
    red = {"parameters": [{"name": "L1.thickness", "vary": True, "value": 330.0},
                          {"name": "L2.sld", "vary": True, "value": 5.1e-6}]}
    rows = changed_values(full, red, {"L2.sld": "L3.sld"})
    assert [r["name"] for r in rows] == ["L1.thickness", "L3.sld"]
    assert rows[0]["units"] == pytest.approx(15.0) and rows[1]["units"] == pytest.approx(1.0)
