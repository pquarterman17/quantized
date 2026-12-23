"""Seeded random test order, to surface order-dependent tests (no-op unless asked).

Set ``QZ_PYTEST_RANDOM_ORDER=<seed>`` (any integer) to shuffle the collected
tests with that seed after every other hook has run. The same seed gives the
same order in every xdist worker (xdist requires that) and on a re-run, so an
order-dependent failure reproduces with the seed the run printed:

    QZ_PYTEST_RANDOM_ORDER=<seed> uv run pytest -n auto

Only the ORDER changes: the same tests are collected and run. ci.yml's
nightly ``backend random order`` job uses it; PR and main runs never set it.
"""

from __future__ import annotations

import os
import random

import pytest


def _seed() -> int | None:
    text = os.environ.get("QZ_PYTEST_RANDOM_ORDER", "").strip()
    if not text:
        return None
    try:
        return int(text)
    except ValueError:
        msg = f"QZ_PYTEST_RANDOM_ORDER must be an integer, got {text!r}"
        raise pytest.UsageError(msg) from None


def pytest_report_header(config: pytest.Config) -> str | None:
    seed = _seed()
    return None if seed is None else f"random test order: QZ_PYTEST_RANDOM_ORDER={seed}"


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    seed = _seed()
    if seed is not None:
        random.Random(seed).shuffle(items)
