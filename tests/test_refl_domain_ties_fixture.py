"""The workspace builds a magnetic-domain second stack on the front end (lib/reflWsDomain.ts); this
pins it to ``domain_ties``: the fixture's ``first`` rows are what the workspace sends for a first
stack (written by reflWsDomain.test.ts), ``expected`` is what ``domain_ties`` makes of them, and the
workspace test compares its own second-stack rows with ``expected``. Either side changing alone
fails one of the two tests."""

from __future__ import annotations

import json
from pathlib import Path

from quantized.calc.refl_domain import domain_ties

FIXTURE = Path(__file__).parent / "fixtures" / "refl_domain_ties.json"


def _build(first: list[dict]) -> list[dict]:
    return domain_ties(first, angle=90.0)


def test_expected_rows_are_what_domain_ties_builds() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fx["expected"] == _build(fx["first"])


def test_only_the_angle_and_the_share_are_free() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    own = [r["name"] for r in fx["expected"] if not r.get("tie")]
    assert sorted(own) == sorted(
        [r["name"] for r in fx["expected"] if r["name"].endswith(".mangle")] + ["mix.fraction"])


def test_the_warnings_the_workspace_shortens_are_still_what_calc_says() -> None:
    """reflWsDomainNotes.ts recognises the server's sentences by their start; each start in the
    fixture must still be in refl_domain.py, so a reworded warning cannot silently stop being
    shortened."""
    path = Path(__file__).parents[1] / "src" / "quantized" / "calc" / "refl_domain.py"
    src = path.read_text(encoding="utf-8")
    flat = " ".join(src.replace('f"', '"').replace('"', " ").split())
    starts = ["the two stacks can trade places", "the data cannot tell the sign of the angles",
              "the angles of the two domains", "the share and"]
    for start in starts:
        assert start in flat, start
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert all(any(w.startswith(s) for s in starts) for w in fx["warnings"])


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
