"""Audit 2: FFT amplitude scaling and frequency-domain filter gains.

Reference answers are analytic: a unit sinusoid has amplitude 1 and mean square
0.5; a filter's gain is 1 in its pass band and 0 at the rejected frequency; a
Butterworth-shaped band-pass/notch maps low to band-pass (Oppenheim & Schafer
ch. 7). Its 1/(1 + q**(2n)) shape is applied as a zero-phase AMPLITUDE gain, so
the gain at a stated edge is 0.5: half amplitude, quarter power (-6 dB), not
the -3 dB point of a causal/IIR Butterworth.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.signal_ifft import inverse_fft_mag_phase
from quantized.calc.spectral import fft_filter, fft_spectral
from quantized.calc.spectral_workbench import spectral_workbench
from quantized.datastruct import DataStruct

FS = 1000.0
T = np.arange(4000) / FS


def _filtered(y: np.ndarray, **kw: object) -> np.ndarray:
    ds = DataStruct.create(T, y[:, None], labels=["s"], units=["V"], metadata={"xUnit": "s"})
    out = spectral_workbench(ds, operation="filter", channels=[0], **kw)  # type: ignore[arg-type]
    return np.asarray(out.values[500:-500, 0])


def test_notch_removes_the_centre_frequency() -> None:
    """Was 0.64 of a 60 Hz line left behind by the default notch."""
    hum = np.sin(2 * np.pi * 60 * T)
    assert np.abs(_filtered(hum, filter_type="notch", cutoff=[60])).max() < 0.01
    far = np.sin(2 * np.pi * 10 * T)
    assert np.abs(_filtered(far, filter_type="notch", cutoff=[60])).max() == pytest.approx(
        1.0, abs=1e-3
    )


def test_narrow_bandpass_has_unit_gain_in_band() -> None:
    """Was 0.36 at the centre of a 57-63 Hz band."""
    tone = np.sin(2 * np.pi * 60 * T)
    got = np.abs(_filtered(tone, filter_type="bandpass", cutoff=[57, 63])).max()
    assert got == pytest.approx(1.0, abs=0.01)


@pytest.mark.parametrize("kind", ["bandpass", "notch"])
def test_band_edges_are_half_gain(kind: str) -> None:
    y = np.sin(2 * np.pi * 10 * T)
    out = fft_filter(T, y, filter_type=kind, cutoff=[50, 70] if kind == "bandpass" else 60,
                     bandwidth=20)
    freq, h = np.asarray(out["freq"]), np.asarray(out["transfer"])
    for edge in (50.0, 70.0):
        assert h[np.argmin(np.abs(freq - edge))] == pytest.approx(0.5, abs=1e-9)


@pytest.mark.parametrize(
    ("kind", "cut", "edge_hz"),
    [("lowpass", 100, 100), ("highpass", 100, 100), ("bandpass", [100, 110], 100),
     ("bandpass", [100, 110], 110), ("notch", 105, 100), ("notch", 105, 110)],
)
def test_a_tone_at_a_stated_edge_keeps_half_its_amplitude(
    kind: str, cut: object, edge_hz: int
) -> None:
    """Measured on the output: RMS ratio 0.5, so power ratio 0.25 (-6 dB)."""
    y = np.sin(2 * np.pi * edge_hz * T)
    out = fft_filter(T, y, filter_type=kind, cutoff=cut, bandwidth=10, detrend=False)
    ratio = np.sqrt(np.mean(np.asarray(out["yFiltered"]) ** 2) / np.mean(y**2))
    assert ratio == pytest.approx(0.5, abs=1e-9)


@pytest.mark.parametrize("detrend", ["mean", "linear", "none"])
@pytest.mark.parametrize(("kind", "cut"), [("highpass", [20]), ("bandpass", [50, 200])])
def test_dc_blocking_filters_block_dc(detrend: str, kind: str, cut: list[float]) -> None:
    """A 5 V offset used to come straight back out of a high-pass."""
    y = 5 + np.sin(2 * np.pi * 100 * T)
    out = _filtered(y, filter_type=kind, cutoff=cut, detrend=detrend)
    assert out.mean() == pytest.approx(0.0, abs=0.01)
    assert np.sqrt(2 * np.mean(out**2)) == pytest.approx(1.0, abs=0.01)


def test_lowpass_keeps_the_offset() -> None:
    out = _filtered(5 + np.sin(2 * np.pi * 100 * T), filter_type="lowpass", cutoff=[10])
    assert out.mean() == pytest.approx(5.0, abs=0.01)


@pytest.mark.parametrize("segment_len", [0, 9])
def test_odd_transform_top_bin_is_folded(segment_len: int) -> None:
    """Odd nfft has no Nyquist bin: its top bin read half the amplitude/power."""
    x = np.arange(9) / 9.0
    y = np.cos(2 * np.pi * 4 * x)
    psd = fft_spectral(
        x, y, window="none", detrend="none", zero_pad=9, scaling="spectrum",
        segment_len=segment_len,
    )
    assert psd["psd"][-1] == pytest.approx(0.5)
    if not segment_len:
        mag = fft_spectral(
            x, y, window="none", detrend="none", zero_pad=9, output_type="magnitude"
        )
        assert mag["magnitude"][-1] == pytest.approx(1.0)


def test_inverse_fft_round_trips_an_odd_length() -> None:
    x = np.arange(9) / 9.0
    y = np.cos(2 * np.pi * 4 * x + 0.3)
    kw = {"window": "none", "detrend": "none", "zero_pad": 9}
    mag = fft_spectral(x, y, output_type="magnitude", **kw)  # type: ignore[arg-type]
    ph = fft_spectral(x, y, output_type="phase", **kw)  # type: ignore[arg-type]
    _, back = inverse_fft_mag_phase(
        mag["freq"], mag["magnitude"], ph["phase"], record_length=9, nfft=9
    )
    np.testing.assert_allclose(back, y, atol=1e-12)


def test_even_length_nyquist_is_not_doubled_in_power_pos() -> None:
    y = np.tile([1.0, -1.0], 8)
    out = fft_filter(np.arange(16.0), y, detrend=False)
    assert out["powerPos"][-1] == pytest.approx(1.0)
