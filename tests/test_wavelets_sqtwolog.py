"""OriginPro's ``wtdenoise thrt:=sqtwolog``: ``T = sqrt(2 * log10(M))``, hard, data independent.

The frozen answers live in ``tests/fixtures/origin_oracle/wtdenoise_sqtwolog.json`` (OriginPro
2026b, written by ``tools/origin_oracle``: cases ``wtdenoise_sigma_n256`` and
``wtdenoise_fine_*``), so these tests run in CI without the private corpus.

``fine_*`` signals have detail coefficients that are a ramp of magnitudes spaced about 1e-5
around the predicted threshold, so a coefficient Origin zeroed or kept reads ``T`` to that
spacing; ``sigma_n256`` is one noise draw at 0.1x, 1x and 10x scale, with an offset and with
a large tone, which separates a data-derived sigma from a fixed one."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

pywt = pytest.importorskip("pywt")

from quantized.calc import wavelet_origin as wo  # noqa: E402
from quantized.calc import wavelets as wv  # noqa: E402
from quantized.calc.signal_ops import run_signal_op  # noqa: E402
from quantized.datastruct import DataStruct  # noqa: E402

ORIGIN = wo.ORIGIN_PERIODIC
FIXTURE = Path(__file__).parent / "fixtures" / "origin_oracle" / "wtdenoise_sqtwolog.json"
CASES: list[dict[str, Any]] = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
FINE = [c for c in CASES if c["id"].startswith("fine_")]


def _t(n: int, level: int) -> float:
    return math.sqrt(2.0 * math.log10(n - (n >> level)))


def _signals(case: dict[str, Any]) -> list[tuple[str, np.ndarray, np.ndarray]]:
    return [
        (nm, np.asarray(y), np.asarray(o))
        for nm, y, o in zip(case["names"], case["y"], case["out"], strict=True)
    ]


@pytest.mark.parametrize("case", FINE, ids=lambda c: c["id"])
def test_threshold_is_bracketed_to_1e_minus_4_by_the_frozen_ramp(case: dict[str, Any]) -> None:
    """The largest coefficient Origin zeroed and the smallest it kept bracket the formula,
    a window no wider than 1e-4, and every kept coefficient is unchanged."""
    w, level = case["wavelet"], case["level"]
    for _, y, out in _signals(case):
        d = np.concatenate(wo.origin_wavedec(pywt, y, w, level)[1:])
        od = np.concatenate(wo.origin_wavedec(pywt, out, w, level)[1:])
        zeroed = np.abs(od) < 1e-8
        lo, hi = np.abs(d)[zeroed].max(), np.abs(d)[~zeroed].min()
        t = _t(y.size, level)
        assert lo < t < hi
        assert hi - lo < 1e-4
        np.testing.assert_allclose(od[~zeroed], d[~zeroed], rtol=0, atol=1e-8)
        # monotone: nothing below the window was kept, nothing above it zeroed
        assert not np.any((np.abs(d) < lo) & ~zeroed)
        assert not np.any((np.abs(d) > hi) & zeroed)


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["id"])
def test_denoise_reproduces_origin_output(case: dict[str, Any]) -> None:
    w, level = case["wavelet"], case["level"]
    for name, y, out in _signals(case):
        rec, info = wv.denoise(y, w, level, ORIGIN, rule="origin-sqtwolog", threshold_mode="hard")
        np.testing.assert_allclose(rec, out, rtol=0, atol=1e-9, err_msg=name)
        t = _t(y.size, level)
        np.testing.assert_allclose(list(info["threshold"].values()), t)
        assert info["sigma"] == {}


def test_threshold_ignores_data_scale_offset_and_tone() -> None:
    """Same noise at 0.1x, 1x, 10x: the kept counts follow the data against a fixed T."""
    case = next(c for c in CASES if c["id"] == "sigma_n256")
    kept = {}
    for name, y, out in _signals(case):
        od = np.concatenate(wo.origin_wavedec(pywt, out, "db4", 3)[1:])
        kept[name] = int(np.count_nonzero(np.abs(od) > 1e-8))
    assert kept["small"] == 0 and kept["tone"] == 0
    assert kept["unit"] == kept["offset"] == 8
    assert kept["big"] == 177


def test_signal_op_entry_and_refusals() -> None:
    case = next(c for c in CASES if c["id"] == "sigma_n256")
    name, y, out = _signals(case)[2]  # the 10x draw: most coefficients survive
    assert name == "big"
    ds = DataStruct.create(
        np.arange(y.size, dtype=float),
        y[:, None],
        labels=["y"],
        units=["V"],
        metadata={"xUnit": "s", "x_column_name": "t", "x_column_unit": "s"},
    )
    args = {"wavelet": "db4", "level": 3, "mode": ORIGIN, "rule": "origin-sqtwolog"}
    got = run_signal_op(ds, "wavelet-denoise", [0], {**args, "threshold": "hard"})
    np.testing.assert_allclose(got.data.values[:, 0], out, rtol=0, atol=1e-9)
    assert got.data.metadata["wavelet"]["rule"] == "origin-sqtwolog"
    with pytest.raises(ValueError, match="hard"):
        run_signal_op(ds, "wavelet-denoise", [0], args)  # the default threshold is soft
    with pytest.raises(ValueError, match="origin-periodic"):
        wv.denoise(y, "db4", 3, "symmetric", rule="origin-sqtwolog", threshold_mode="hard")


def test_threshold_formula_counts_every_thresholded_detail_coefficient() -> None:
    coeffs = [np.zeros(8), np.ones(8), np.ones(16), np.ones(32)]
    kept, t = wo.sqtwolog_threshold(coeffs)
    assert t == pytest.approx(math.sqrt(2.0 * math.log10(56)))
    assert t == pytest.approx(math.sqrt(2.0 * math.log(56)) * math.sqrt(math.log10(math.e)))
    assert all(k.size == c.size for k, c in zip(kept, coeffs, strict=True))
    with pytest.raises(ValueError, match="no detail"):
        wo.sqtwolog_threshold([np.zeros(4)])
