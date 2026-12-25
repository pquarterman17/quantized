"""Shared pytest fixtures + golden helpers.

Golden cases compare a Python parse against frozen quantized_matlab output
(committed under tests/golden/). The corpus fixtures are committed under
tests/fixtures/ so the parity tests run in CI without MATLAB.
"""

from __future__ import annotations

import atexit
import json
import math
import os
import shutil
import tempfile
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.testclient import TestClient as StarletteTestClient

from quantized.app import create_app
from quantized.auth import TOKEN_HEADER
from quantized.datastruct import DataStruct
from quantized.io.origin_project import import_manifest, opju_figure_pipeline
from quantized.io.origin_project.opju_second_axis_fields import CURVE_FIELDS, FIELDS
from quantized.security import ALLOWED_HOSTS


@pytest.fixture(autouse=True)
def _origin_figures_name_their_fields(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every figure and curve key a test's Origin import PRODUCES has a second-axis treatment
    (``opju_second_axis_fields``, F-1604), however the decoder added it: a key without one would
    silently keep a layer whole."""
    for module, name in _ORIGIN_STEPS:
        step = getattr(module, name)

        def checked(figures: Any, *args: Any, _step: Any = step) -> Any:
            _assert_fields_known(figures)
            out = _step(figures, *args)
            _assert_fields_known(out)
            return out

        monkeypatch.setattr(module, name, checked)


def _assert_fields_known(figures: Any) -> None:
    for fig in figures:
        unknown = {k for k in fig if not k.startswith("_")} - set(FIELDS) - {"second_y"}
        assert not unknown, f"figure keys with no entry in FIELDS: {sorted(unknown)}"
        for curve in fig.get("curves") or []:
            extra = {k for k in curve if not k.startswith("_")} - set(CURVE_FIELDS)
            assert not extra, f"curve keys with no entry in CURVE_FIELDS: {sorted(extra)}"


# app.py's Host-header guard (DNS-rebinding defense) only allows this app's
# own hostnames. FastAPI's TestClient sends ``Host: testserver``, so every
# TestClient test in the suite would 403 without this — extended here, in
# the ONE place all call sites share, instead of per-file fixtures.
# Production's default set (127.0.0.1/localhost/::1) never includes it.
ALLOWED_HOSTS.add("testserver")

# the pipeline's last step (tests that call ``opju_figures``) and the import's (the split)
_ORIGIN_STEPS = (
    (opju_figure_pipeline, "settle_unresolved"),
    (import_manifest, "split_second_axis"),
)


# Every /api route but /api/health needs the app's API token (quantized.auth).
# The suite builds ~100 module-level ``TestClient(app)``s, so -- like the Host
# set above -- authentication is added here, once, for all of them: each
# TestClient over an app that has a token sends it in the header programmatic
# callers use. ``test_api_auth.py`` drops the header to test the refusals.
_starlette_test_client_init = StarletteTestClient.__init__


def _authenticated_init(self: StarletteTestClient, app: Any, *args: Any, **kwargs: Any) -> None:
    _starlette_test_client_init(self, app, *args, **kwargs)
    token = getattr(getattr(app, "state", None), "api_token", None)
    if isinstance(token, str):
        self.headers.setdefault(TOKEN_HEADER, token)


StarletteTestClient.__init__ = _authenticated_init  # type: ignore[method-assign]

# Group F: the large-workbook transfer store lives in the user CACHE dir. The
# suite must never read or write the real one (a `with TestClient(...)` runs
# the startup sweep), so point it at a throwaway dir for this process (each
# xdist worker imports this file, so each gets its own) -- unconditionally,
# so a developer's own exported QZ_TRANSFER_DIR is never swept by the suite
# -- and remove it when the process exits.
_TRANSFER_TEST_DIR = tempfile.mkdtemp(prefix="qz-transfer-test-")
os.environ["QZ_TRANSFER_DIR"] = _TRANSFER_TEST_DIR
atexit.register(shutil.rmtree, _TRANSFER_TEST_DIR, ignore_errors=True)

# Same isolation for the persistent Origin upload staging cache
# (routes/_uploadcache.py), which also lives in the user CACHE dir.
_UPLOAD_TEST_DIR = tempfile.mkdtemp(prefix="qz-uploads-test-")
os.environ["QZ_UPLOAD_CACHE_DIR"] = _UPLOAD_TEST_DIR
atexit.register(shutil.rmtree, _UPLOAD_TEST_DIR, ignore_errors=True)

TESTS_DIR = Path(__file__).parent
FIXTURES = TESTS_DIR / "fixtures"
GOLDEN = TESTS_DIR / "golden"


def _resolve_test_data_corpus() -> Path:
    """Sibling instrument corpus (see ../test-data/README.md; ORIGIN_GAP_PLAN #45).

    ``TESTS_DIR.parent.parent`` assumes ``tests/`` sits directly below a repo
    root that is itself a sibling of ``test-data`` -- true for the main
    checkout, but a worktree agent lives an extra ``.claude/worktrees/<name>``
    deep, so that relative path silently resolves to a nonexistent location
    and ``corpus_dir`` skips without saying why. Fall back to walking up from
    ``TESTS_DIR`` for a ``test-data`` sibling (works from any nesting depth).
    """
    candidate = TESTS_DIR.parent.parent / "test-data"
    if candidate.is_dir():
        return candidate
    for ancestor in TESTS_DIR.resolve().parents:
        walked = ancestor / "test-data"
        if walked.is_dir():
            return walked
    return candidate  # let corpus_dir's own .is_dir() check skip cleanly


# Local-only, like the MATLAB corpus — tests using it carry @pytest.mark.realdata.
TEST_DATA_CORPUS = _resolve_test_data_corpus()


@pytest.fixture
def shipped_mpl_defaults() -> Iterator[None]:
    """matplotlib as it ships (DejaVu Sans, 100 dpi), whatever matplotlibrc this
    machine has: for a test that draws its own figure and measures text on it."""
    with matplotlib.rc_context():
        matplotlib.rcdefaults()
        yield


@pytest.fixture(scope="session")
def app() -> FastAPI:
    """A single session-scoped FastAPI instance for tests that just need
    ``client.get/post`` against the real app — avoids re-building the app
    (routers, plugin loading) once per test module."""
    return create_app()


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES


@pytest.fixture
def corpus_dir() -> Path:
    """Root of the ../test-data corpus; skips when the sibling is absent (CI)."""
    if not TEST_DATA_CORPUS.is_dir():
        pytest.skip("../test-data corpus not present")
    return TEST_DATA_CORPUS


@pytest.fixture
def load_golden() -> Callable[[str], dict[str, Any]]:
    def _load(name: str) -> dict[str, Any]:
        path = GOLDEN / name
        if not path.exists():
            pytest.skip(
                f"golden file missing: {name} "
                "(run the matching tools/matlab/freeze_*.m script)"
            )
        return json.loads(path.read_text(encoding="utf-8"))

    return _load


@pytest.fixture
def compare_calc() -> Callable[..., None]:
    """Recursively compare a calc result to a frozen golden value.

    dict -> per-key; list/array -> assert_allclose (reshaped to the result's
    shape, since MATLAB jsonencode flattens N x 1); scalar -> isclose with
    NaN treated as equal.
    """

    def _cmp(result: Any, expected: Any, rtol: float = 1e-9, atol: float = 1e-12) -> None:
        if isinstance(expected, dict):
            assert isinstance(result, dict), f"expected dict, got {type(result)}"
            for key, value in expected.items():
                assert key in result, f"missing key: {key}"
                _cmp(result[key], value, rtol, atol)
        elif isinstance(expected, list) and expected and isinstance(expected[0], dict | str):
            # list of structs or strings (peaks, warnings) -> compare element-wise
            assert isinstance(result, list | tuple), f"expected list, got {type(result)}"
            assert len(result) == len(expected), f"list length {len(result)} != {len(expected)}"
            for res_item, exp_item in zip(result, expected, strict=True):
                _cmp(res_item, exp_item, rtol, atol)
        elif isinstance(expected, list):
            res = np.asarray(result, dtype=float)
            exp = np.asarray(expected, dtype=float).reshape(res.shape)
            np.testing.assert_allclose(res, exp, rtol=rtol, atol=atol)
        elif isinstance(expected, str):
            assert result == expected, f"{result!r} != {expected!r}"
        elif expected is None or (isinstance(expected, float) and math.isnan(expected)):
            assert result is None or (isinstance(result, float) and math.isnan(result))
        else:
            np.testing.assert_allclose(float(result), float(expected), rtol=rtol, atol=atol)

    return _cmp


@pytest.fixture
def assert_golden(
    load_golden: Callable[[str], dict[str, Any]],
) -> Callable[..., None]:
    """Assert a DataStruct matches a frozen MATLAB golden (labels/units/time/values).

    MATLAB jsonencode flattens N×1 columns, so values are reshaped to the
    parsed matrix shape before comparison. NaN compares equal (equal_nan).
    """

    def _assert(ds: DataStruct, name: str, rtol: float = 1e-9, atol: float = 1e-9) -> None:
        ref = load_golden(name)
        assert list(ds.labels) == list(ref["labels"]), f"{name}: labels"
        assert list(ds.units) == list(ref["units"]), f"{name}: units"
        np.testing.assert_allclose(
            ds.time, np.asarray(ref["time"], dtype=float), rtol=rtol, atol=atol
        )
        ref_values = np.asarray(ref["values"], dtype=float).reshape(ds.values.shape)
        np.testing.assert_allclose(ds.values, ref_values, rtol=rtol, atol=atol)

    return _assert


# CI sharding hook (ci.yml backend-tests): a no-op unless QZ_PYTEST_SHARD is
# set. Re-exported here so pytest registers it; the logic lives in _ci_shard.
from _ci_shard import pytest_collection_modifyitems  # noqa: E402,F401


def pytest_configure(config: pytest.Config) -> None:
    # Seeded random order (ci.yml's nightly random-order job): a no-op unless
    # QZ_PYTEST_RANDOM_ORDER is set. Registered as its own plugin because the
    # sharding hook above already holds this module's modifyitems name.
    import _ci_order

    config.pluginmanager.register(_ci_order, "qz_ci_order")
