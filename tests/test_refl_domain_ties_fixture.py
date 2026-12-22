"""The workspace builds a magnetic-domain second stack on the front end (lib/reflWsDomain.ts); this pins it to
``domain_ties``: the fixture's ``first`` rows are what the workspace sends for a first stack (written by
reflWsDomain.test.ts), ``expected`` is what ``domain_ties`` makes of them, and the workspace test compares its own
second-stack rows with ``expected``. Either side changing alone fails one of the two tests."""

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
