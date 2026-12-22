"""The workspace builds a magnetic-domain second stack on the front end (lib/reflWsDomain.ts); this
pins it to ``moment_domain``: the fixture's ``first`` rows are what the workspace sends for a first
stack (written by reflWsDomain.test.ts), ``expected`` is what ``moment_domain`` makes of them,
and the workspace test compares its own second-stack rows with ``expected``. Either side
changing alone fails one of the two tests."""

from __future__ import annotations

import json
import re
from pathlib import Path

from quantized.calc.refl_domain import moment_domain

FIXTURE = Path(__file__).parent / "fixtures" / "refl_domain_ties.json"


def _build(first: list[dict]) -> list[dict]:
    return moment_domain(first)


def test_expected_rows_are_what_moment_domain_builds() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fx["expected"] == _build(fx["first"])


def test_only_the_share_the_factor_and_the_angle_are_free() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    own = [r["name"] for r in fx["expected"] if not r.get("tie")]
    assert sorted(own) == ["mix.fraction", "mix.moment_angle", "mix.moment_scale"]
    assert not any(r["name"].endswith(".mangle") for r in fx["expected"])


def test_the_warnings_the_workspace_shortens_are_still_what_calc_says() -> None:
    """reflWsDomainNotes.ts recognises the server's sentences by their start; each start in the
    fixture must still be in refl_domain.py, so a reworded warning cannot silently stop being
    shortened."""
    path = Path(__file__).parents[1] / "src" / "quantized" / "calc" / "refl_domain.py"
    src = path.read_text(encoding="utf-8")
    flat = " ".join(src.replace('f"', '"').replace('"', " ").split())
    moment = (path.parent / "refl_domain_moment.py").read_text(encoding="utf-8")
    flat += " " + " ".join(moment.replace('f"', '"').replace('"', " ").split())
    starts = ["the two stacks can trade places", "the data cannot tell the sign of the angles",
              "the angles of the two domains", "the share and",
              "the second domain has no moment", "the two domains have the same moment and angle",
              "the data cannot tell the sign of the moment of"]
    for start in starts:
        assert start in flat, start
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert all(any(w.startswith(s) for s in starts) for w in fx["warnings"])


def test_the_sign_warning_reads_as_the_workspace_expects_for_every_data_set() -> None:
    """The sentence is built from parts, so it is made here, for the first data set and for one
    with its own factor, and held against the pattern reflWsDomainNotes.ts matches."""
    from quantized.calc.refl_domain_moment import moment_factor_sign_notes
    from quantized.calc.refl_model import ReflParams

    def factor(name: str) -> dict[str, object]:
        return {"name": name, "value": 0.5, "vary": True, "min": -1.0, "max": 1.0}

    params = ReflParams([factor("mix.moment_scale"), factor("S2.mix.moment_scale"),
                         {"name": "mix.moment_angle", "value": 90.0, "vary": False}])
    notes = moment_factor_sign_notes(params, params.full(params.x0()))
    shape = re.compile(r"^the data cannot tell the sign of the moment of the second domain"
                       r"( of data set S\d)? at 90 degrees")
    assert len(notes) == 2 and all(shape.match(n) for n in notes), notes
    assert "data set S2" in notes[1]
    ts = (Path(__file__).parents[1] / "frontend/src/components/workshops/reflworkspace"
          / "reflWsDomainNotes.ts").read_text(encoding="utf-8")
    assert f"/{shape.pattern}/" in ts


def test_the_report_names_each_domains_profiles() -> None:
    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    z = [0.0, 10.0, 20.0]
    prof = {"z": z, "nuclear": [0.0, 4e-6, 0.0], "magnetic": [0.0, 1e-6, 0.0],
            "angle": [None, 0.0, None]}
    two = {**prof, "angle": [None, 90.0, None]}
    curves = {"channels": [], "sld": [], "magnetic": [
        {**prof, "set": "S1", "stack": "stack 1 · 75.0 %"},
        {**two, "set": "S1", "stack": "stack 2 · 25.0 %"}]}
    titles = [b["name"] for b in refl_fit_figure_blocks(curves, "dr")]
    assert titles == ["SLD profile (stack 1 · 75.0 %)", "Magnetisation angle (stack 1 · 75.0 %)",
                      "SLD profile (stack 2 · 25.0 %)", "Magnetisation angle (stack 2 · 25.0 %)"]
