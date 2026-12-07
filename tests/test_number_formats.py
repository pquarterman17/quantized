"""The tick number looks (thousands, percent, custom pattern) agree with the screen.

``tests/fixtures/wire/number_formats.json`` is written by the screen's vitest
(``frontend/src/lib/tickFormatsFixture.test.ts``); this loads it and requires the export's
twin (``calc/number_pattern.py``, wired by ``calc/figure_ticks``) to give the same text for
the same value. The rules are stated in ``calc/number_pattern.py``.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from quantized.calc.figure_ticks import axis_tick_formatter
from quantized.calc.number_pattern import (
    ParsedPattern,
    format_pattern,
    parse_number_pattern,
    tick_number_text,
)

_FILE = Path(__file__).parent / "fixtures" / "wire" / "number_formats.json"
FIXTURE = json.loads(_FILE.read_text("utf8"))


def _incr(ticks: list[float]) -> float:
    s = sorted(ticks)
    gaps = [b - a for a, b in zip(s, s[1:], strict=False) if b > a]
    return min(gaps) if gaps else 0.0


@pytest.mark.parametrize("case", FIXTURE["pattern_cases"], ids=lambda c: c["pattern"])
def test_pattern_matches_screen(case: dict[str, object]) -> None:
    p = parse_number_pattern(str(case["pattern"]))
    assert isinstance(p, ParsedPattern)
    got = [format_pattern(float(v), p) for v in case["values"]]  # type: ignore[attr-defined]
    assert got == case["labels"]


@pytest.mark.parametrize("case", FIXTURE["tick_cases"], ids=lambda c: c["name"])
def test_tick_labels_match_screen(case: dict[str, object]) -> None:
    fmt = dict(case["fmt"])  # type: ignore[call-overload]
    ticks = [float(t) for t in case["ticks"]]  # type: ignore[attr-defined]
    pattern = parse_number_pattern(fmt["pattern"]) if "pattern" in fmt else None
    incr = _incr(ticks)
    got = [
        tick_number_text(
            t,
            incr,
            int(fmt["digits"]),
            thousands=bool(fmt.get("thousands")),
            percent=bool(fmt.get("percent")),
            pattern=pattern if isinstance(pattern, ParsedPattern) else None,
        )
        for t in ticks
    ]
    assert got == case["labels"]
    # the matplotlib formatter the export installs gives the same text, by value
    f = axis_tick_formatter({"mode": "fixed", **fmt})
    assert f is not None
    assert [f.text(t, incr) for t in reversed(ticks)] == list(reversed(case["labels"]))  # type: ignore[call-overload,attr-defined]


def test_rules() -> None:
    assert tick_number_text(0.5, 0.0, 0, percent=True) == "50%"
    assert tick_number_text(-0.001, 0.0, 2, thousands=True) == "0.00"
    assert tick_number_text(1e21, 0.0, 2, thousands=True) == "1.00e+21"
    assert tick_number_text(math.nan, 1.0, 0, percent=True) == ""
    assert tick_number_text(0.125, 0.0, 2, thousands=True) == "0.13"  # a tie rounds away from zero
    assert tick_number_text(2.5, 0.0, 0, thousands=True) == "3"


def test_invalid_pattern_is_ignored_and_other_modes_untouched() -> None:
    plain = axis_tick_formatter({"mode": "fixed", "digits": 2})
    bad = axis_tick_formatter({"mode": "fixed", "digits": 2, "pattern": "x"})
    assert plain is not None and bad is not None
    assert bad.text(1234.5, 1.0) == plain.text(1234.5, 1.0)
    sci = axis_tick_formatter({"mode": "sci", "digits": 2, "thousands": True, "percent": True})
    assert sci is not None and sci.text(1234.5, 1.0) == "1.234e+3"
