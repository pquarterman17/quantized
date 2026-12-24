"""Grids of curves: Nanonis ``.3ds``, WSxM ``.gsi`` and Igor 3-D waves with an
axis in their third dimension. Synthetic files, then the instrument corpus."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pytest

from fixtures.make_import_fixtures import ibw_bytes
from quantized.calc.force_curve import ForceSettings, analyze_force_curve
from quantized.calc.force_header import header_hints
from quantized.datastruct import DataStruct
from quantized.io import _curve_grid
from quantized.io.registry import import_auto, import_auto_sheets
from test_io_wsxm_curves import _header

# --- Nanonis .3ds ---------------------------------------------------------------

NX, NY, N = 3, 2, 5
FIXED = "Sweep Start;Sweep End"
EXPERIMENT = "X (m);Y (m);Z (m)"


def _nanonis(**change: str) -> bytes:
    head = {
        "Grid dim": f'"{NX} x {NY}"',
        "Sweep Signal": '"Bias (V)"',
        "Fixed parameters": f'"{FIXED}"',
        "Experiment parameters": f'"{EXPERIMENT}"',
        "# Parameters (4 byte)": "5",
        "Points": str(N),
        "Channels": '"Current (A);LI X (V)"',
        **change,
    }
    text = "".join(f"{k}={v}\r\n" for k, v in head.items())
    return text.encode("latin-1") + b":HEADER_END:\r\n"


def _point(p: int) -> np.ndarray:
    params = [-1.0, 1.0 + p, p * 1e-9, p * 2e-9, 5e-9]
    return np.array([*params, *(100 * p + np.arange(N)), *(-100 * p - np.arange(N))])


def _grid(points: int = NX * NY) -> bytes:
    return np.concatenate([_point(p) for p in range(points)]).astype(">f4").tobytes()


def _save(tmp_path: Path, raw: bytes, name: str) -> Path:
    path = tmp_path / name
    path.write_bytes(raw)
    return path


def _curve(ds: DataStruct, point: int) -> tuple[np.ndarray, np.ndarray]:
    rows = ds.values[:, ds.labels.index("Point")] == point
    return ds.time[rows], ds.values[rows]


def test_every_grid_point_keeps_its_own_sweep_values_and_position(tmp_path: Path) -> None:
    curves, points = import_auto_sheets(_save(tmp_path, _nanonis() + _grid(), "g.3ds"))
    assert curves.labels == ("Current", "LI X", "Point", "X", "Y")
    assert curves.units == ("A", "V", "", "m", "m")
    assert (curves.metadata["x_column_name"], curves.metadata["x_column_unit"]) == ("Bias", "V")
    assert curves.values.shape == (NX * NY * N, 5)
    x, v = _curve(curves, 5)  # the fifth point: index 4
    assert x.tolist() == np.linspace(-1.0, 5.0, N).tolist()
    assert v[:, 0].tolist() == [400.0, 401.0, 402.0, 403.0, 404.0]
    assert v[:, 1].tolist() == [-400.0, -401.0, -402.0, -403.0, -404.0]
    assert np.allclose(v[:, 3:], [4e-9, 8e-9])
    assert points.time.tolist() == [1, 2, 3, 4, 5, 6]
    assert points.labels == ("Sweep Start", "Sweep End", "X", "Y", "Z")
    assert points.units == ("V", "V", "m", "m", "m")
    assert curves.metadata["default_value_channels"] == [0]
    # not "Scatter": that hint means a peak list, drawn as sticks
    assert curves.metadata["default_trace"] == "Dots"


def test_a_grid_stopped_early_keeps_its_finished_points(tmp_path: Path) -> None:
    ds = import_auto(_save(tmp_path, _nanonis() + _grid(4), "g.3ds"))
    assert ds.values.shape[0] == 4 * N
    assert any("4 of 6 points were measured" in n for n in ds.metadata["notes"])


@pytest.mark.parametrize(
    ("change", "tail", "words"),
    [
        ({}, b"\x00" * 4, "does not fit the header"),
        ({"# Parameters (4 byte)": "4"}, b"", "names 5 point parameters but declares 4"),
        ({"Fixed parameters": '"A;B"'}, b"", "its axis is not known"),
        ({"Segment Start (V)": "0"}, b"", "its axis is not known"),
        ({"Points": "many"}, b"", "no usable 'Points'"),
        ({"Points": "2000000000"}, b"", "the limit is"),
    ],
)
def test_a_nanonis_grid_that_cannot_be_placed_is_refused(
    tmp_path: Path, change: dict[str, str], tail: bytes, words: str
) -> None:
    with pytest.raises(ValueError, match=re.escape(words)):
        import_auto(_save(tmp_path, _nanonis(**change) + _grid() + tail, "g.3ds"))


# --- WSxM .gsi ------------------------------------------------------------------

ROWS, COLS, RAMP = 2, 3, 4
TOPO = np.array([[10, 20, 30], [40, 50, 60]])
SIGNAL = np.arange(RAMP * ROWS * COLS).reshape(RAMP, ROWS, COLS) * 7 - 60
Z = [0.0, 0.5, 2.0, 9.0]  # uneven, as a sine ramp is


def _gsi(
    signal: np.ndarray = SIGNAL,
    listed: np.ndarray | None = None,
    **general: str,
) -> bytes:
    shown = signal if listed is None else listed
    limits = {"Topography maximum": "60", "Topography minimum": "10"}
    for k in range(RAMP):
        limits[f"Image {k:03d} maximum spectroscopy data"] = str(shown[k].max())
        limits[f"Image {k:03d} minimum spectroscopy data"] = str(shown[k].min())
    head = _header(
        "WSxM file copyright UAM\r\nSpectroscopy Imaging Image file",
        {
            "Control": {"X Amplitude": "100 nm", "Y Amplitude": "50 nm"},
            "General Info": {
                "Acquisition channel": "Normal force",
                "ADC to V conversion factor": "0.5",
                "Conversion factor 0 for input channel": "1 V",
                "Conversion offset 0 for input channel": "0 V",
                "Force constant": "2.5 N/m",
                "Image Data Type": "short",
                "Number of columns": str(COLS),
                "Number of points per ramp": str(RAMP),
                "Number of rows": str(ROWS),
                "Output channel": "Z",
                "Spectroscopy direction": "Forward",
                "Z Amplitude": "5 nm",
                **general,
            },
            "maxmins list": limits,
            "Spectroscopy images ramp value list": {
                f"Image {k:03d}": f"{z} nm" for k, z in enumerate(Z)
            },
        },
    )
    body = np.concatenate([TOPO.ravel(), signal.ravel()]).astype("<i2")
    return head + body.tobytes()


def test_a_force_volume_gives_each_pixel_its_curve(tmp_path: Path) -> None:
    curves, points = import_auto_sheets(_save(tmp_path, _gsi(), "v.gsi"))
    assert curves.labels == ("Normal force", "Point", "Column", "Row")
    assert curves.units == ("V", "", "", "")
    x, v = _curve(curves, 5)  # row 2, column 2
    assert x.tolist() == Z and curves.metadata["x_column_unit"] == "nm"
    assert v[:, 0].tolist() == (SIGNAL[:, 1, 1] * 0.5).tolist()
    assert v[0, 2:].tolist() == [2.0, 2.0]
    assert points.labels[-1] == "Height" and points.units[-1] == "nm"
    assert points.values[:, -1].tolist() == [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]
    assert header_hints(curves.metadata)["spring_constant"].value == 2.5


def test_a_channel_listed_without_sign_keeps_the_stored_sign_and_says_so(tmp_path: Path) -> None:
    ds = import_auto(_save(tmp_path, _gsi(listed=np.abs(SIGNAL)), "v.gsi"))
    assert ds.values[:, 0].min() == SIGNAL.min() * 0.5
    assert any("without their sign" in n for n in ds.metadata["notes"])


@pytest.mark.parametrize(
    ("raw", "words"),
    [
        (_gsi(listed=SIGNAL + 1), "do not match the smallest and largest"),
        (_gsi() + b"\x00\x00", "does not fit the header"),
        (_gsi(**{"Image Data Type": "double"}), "only 'short' is read"),
        (_gsi(**{"Conversion factor 0 for input channel": "3 nm"}), "its own conversion"),
    ],
)
def test_a_force_volume_that_does_not_add_up_is_refused(
    tmp_path: Path, raw: bytes, words: str
) -> None:
    with pytest.raises(ValueError, match=words):
        import_auto(_save(tmp_path, raw, "v.gsi"))


# --- Igor 3-D waves ---------------------------------------------------------------

CUBE = np.arange(24, dtype=float).reshape(4, 3, 2)  # numpy order: bias, y, x


def test_an_igor_wave_with_a_bias_axis_is_a_curve_per_pixel(tmp_path: Path) -> None:
    raw = ibw_bytes(
        CUBE, name="dIdV", dx=(1e-9, 2e-9, 0.25), x0=(0.0, 1e-9, -0.5),
        dim_units=("m", "m", "V"), data_units="A",
    )  # fmt: skip
    ds = import_auto(_save(tmp_path, raw, "map.ibw"))
    assert ds.labels == ("dIdV", "Point", "X", "Y") and ds.units == ("A", "", "m", "m")
    x, v = _curve(ds, 4)  # x index 1, y index 1
    assert x.tolist() == [-0.5, -0.25, 0.0, 0.25] and ds.metadata["x_column_unit"] == "V"
    assert v[:, 0].tolist() == CUBE[:, 1, 1].tolist()
    assert np.allclose(v[0, 2:], [1e-9, 3e-9])


def test_an_igor_stack_without_a_third_axis_is_still_refused(tmp_path: Path) -> None:
    raw = ibw_bytes(CUBE, dim_units=("m", "m", ""))
    with pytest.raises(ValueError, match="which 2-D slice to take is a choice"):
        import_auto(_save(tmp_path, raw, "stack.ibw"))


def test_a_grid_over_the_row_limit_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_curve_grid, "MAX_MAP_POINTS", 10)
    with pytest.raises(ValueError, match="Export a smaller part of the grid"):
        _curve_grid.check_grid_size(6, 2)


# --- the instrument corpus ----------------------------------------------------------


@pytest.mark.realdata
def test_corpus_nanonis_grid_matches_its_header_and_ohms_law(corpus_dir: Path) -> None:
    path = next((corpus_dir / "nanonis").rglob("*.3ds"))
    curves, points = import_auto_sheets(path)
    head = curves.metadata["nanonis_header"]
    nx, ny = curves.metadata["nanonis_grid"]
    cx, cy, width, height, angle = map(float, head["Grid settings"].split(";"))
    # the stored positions are the cell centres of the stated, clockwise-turned grid
    col, row = np.tile(np.arange(nx), ny), np.repeat(np.arange(ny), nx)
    u, v = ((col + 0.5) / nx - 0.5) * width, ((row + 0.5) / ny - 0.5) * height
    t = -np.deg2rad(angle)
    x, y = (points.values[:, points.labels.index(k)] for k in ("X", "Y"))
    dx = x - (cx + u * np.cos(t) - v * np.sin(t))
    dy = y - (cy + u * np.sin(t) + v * np.cos(t))
    assert np.ptp(dx) < 1e-13 and np.ptp(dy) < 1e-13  # the cell is 1.7e-10 m
    assert abs(dx.mean()) < width / nx and abs(dy.mean()) < height / ny
    # the current has the sign of the bias at both ends: the sweep runs start to end
    n = curves.metadata["curve_grid_samples"]
    bias, current = curves.time.reshape(-1, n), curves.values[:, 0].reshape(-1, n)
    assert (np.sign(current[:, :20].mean(axis=1)) == np.sign(bias[:, 0])).all()
    assert (np.sign(current[:, -20:].mean(axis=1)) == np.sign(bias[:, -1])).all()


@pytest.mark.realdata
def test_corpus_force_volume_height_and_sensitivity(corpus_dir: Path) -> None:
    path = next((corpus_dir / "wsxm").rglob("*Normalforce*.gsi"))
    curves, points = import_auto_sheets(path)
    assert "notes" in curves.metadata and curves.values.shape[0] == 64 * 64 * 512
    # the height span is also ADC step x gain 5 x 32 nm/V from the header's own piezo numbers
    raw = path.read_bytes()
    size = int(re.search(rb"Image header size: *(\d+)", raw).group(1))  # type: ignore[union-attr]
    topo = np.frombuffer(raw, "<i2", 4096, size).astype(float)
    assert np.allclose(points.values[:, 2], (topo - topo.min()) * 0.000305176 * 5 * 32.0, atol=1e-3)
    spring = header_hints(curves.metadata)["spring_constant"].value
    assert spring == pytest.approx(5.33904)
    # contact: every pixel's last 3 nm give the same optical sensitivity, within 3 %
    slopes = []
    for point in range(1, 4097, 256):
        z, v = _curve(curves, point)
        end = z > z.max() - 3
        slopes.append(np.polyfit(z[end], v[end, 0], 1)[0])
    assert np.std(slopes) / np.mean(slopes) < 0.03
    # and the force tool takes the curve with it: in contact the tip moves as far as Z does
    z, v = _curve(curves, 1)
    res = analyze_force_curve(
        (z, v[:, 0]),
        None,
        ForceSettings(
            defl_unit="V",
            spring_constant=spring,
            sensitivity=1 / float(np.mean(slopes)),
            time_ordered=False,
        ),
    )
    force = res.branches[0].force
    assert force is not None and np.isfinite(force).any()


@pytest.mark.realdata
def test_corpus_igor_bias_map_axis_matches_its_note(corpus_dir: Path) -> None:
    path = next((corpus_dir / "asylum").rglob("*AtomManipulation*.ibw"))
    ds = import_auto(path)
    assert ds.metadata["curve_grid_points"] == 64 * 8 and ds.metadata["x_column_unit"] == "V"
    assert ds.time[0] == pytest.approx(-0.5, abs=1e-3)
    assert ds.units[2:] == ("m", "m")
