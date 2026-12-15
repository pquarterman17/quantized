"""The decoder's own progress reports (``io/origin_project/progress.py``).

The route installs a listener for the duration of the read and the long passes of an ``.opju``
decode report into it: per-workbook ("names and units 3 of N"), by position in the file for the
worksheet walk. Reporting must never change a decoded value, must keep moving, and must be where
a cancelled job stops.
"""

from __future__ import annotations

import hashlib
import re
import time

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import read_origin_project_all
from quantized.io.origin_project.progress import listening, report, scaled, stage, ticker


def test_report_is_a_no_op_without_a_listener() -> None:
    report(0.5, "nothing hears this")
    with stage(0.0, 0.5):
        report(1.0, "still nothing")
    ticker(10, "x")(3)


def test_stage_maps_a_pass_into_its_share_and_nests() -> None:
    seen: list[tuple[float, str]] = []
    with listening(lambda f, m: seen.append((round(f, 6), m))):
        with stage(0.2, 0.6):
            report(0.5, "a")
            with stage(0.5, 1.0):
                report(1.0, "b")
        report(1.0, "c")
    assert seen == [(0.4, "a"), (0.6, "b"), (1.0, "c")]


def test_the_listener_is_gone_after_the_block() -> None:
    seen: list[str] = []
    with listening(lambda f, m: seen.append(m)):
        report(0.1, "in")
    report(0.2, "out")
    assert seen == ["in"]


def test_a_ticker_reports_each_whole_percent_once_with_its_counts() -> None:
    seen: list[tuple[float, str]] = []
    with listening(lambda f, m: seen.append((f, m))):
        tick = ticker(1000, "Reading {i} of {n}")
        for i in range(1000):
            tick(i)
    assert len(seen) == 100  # a loop of a thousand makes about a hundred reports, not a thousand
    assert seen[0] == (0.0, "Reading 0 of 1000")
    assert seen[-1][1] == "Reading 990 of 1000"
    assert [f for f, _ in seen] == sorted(f for f, _ in seen)


def test_a_listener_that_raises_stops_the_pass() -> None:
    class Cancelled(Exception):
        pass

    def cancel(f: float, m: str) -> None:
        raise Cancelled

    with listening(cancel), pytest.raises(Cancelled):
        ticker(10, "x")(0)


def test_scaled_none_stays_none() -> None:
    assert scaled(None, 0.0, 1.0) is None


def _digest(ds: object, books: list[object]) -> str:
    h = hashlib.sha256()
    for d in [ds, *books]:
        h.update(np.ascontiguousarray(d.time).tobytes())  # type: ignore[attr-defined]
        h.update(np.ascontiguousarray(d.values).tobytes())  # type: ignore[attr-defined]
        h.update(repr((d.labels, d.units)).encode())  # type: ignore[attr-defined]
    return h.hexdigest()


@pytest.mark.realdata
def test_realdata_opju_reports_per_workbook_keeps_moving_and_changes_no_value() -> None:
    src = origin_corpus_dir() / "Hc2 data.opju"
    if not has_project(src):
        pytest.skip("Hc2 data.opju not in the local corpus")
    plain = _digest(*read_origin_project_all(src))
    seen: list[tuple[float, str, float]] = []
    t0 = time.perf_counter()
    with listening(lambda f, m: seen.append((f, m, time.perf_counter() - t0))):
        listened = _digest(*read_origin_project_all(src))
    assert listened == plain  # progress reads a position and nothing else
    fractions = [f for f, _, _ in seen]
    assert fractions == sorted(fractions)
    assert 0.0 <= fractions[0] and fractions[-1] <= 1.0
    per_book = [m for _, m, _ in seen if re.fullmatch(r".*names and units \d+ of \d+", m)]
    assert per_book, "no per-workbook report"
    assert all(m.startswith("Reading workbooks") for _, m, _ in seen)
    # nothing goes silent for long, so Cancel (which acts at the next report) is prompt
    times = [t for _, _, t in seen]
    assert max(b - a for a, b in zip(times, times[1:], strict=False)) < 3.0


@pytest.mark.realdata
def test_realdata_a_cancelling_listener_stops_the_decode_at_its_next_report() -> None:
    src = origin_corpus_dir() / "Hc2 data.opju"
    if not has_project(src):
        pytest.skip("Hc2 data.opju not in the local corpus")

    class Cancelled(Exception):
        pass

    calls = [0]

    def cancel_on_second(f: float, m: str) -> None:
        calls[0] += 1
        if calls[0] == 2:
            raise Cancelled

    t0 = time.perf_counter()
    with listening(cancel_on_second), pytest.raises(Cancelled):
        read_origin_project_all(src)
    assert time.perf_counter() - t0 < 3.0  # well short of the whole read
