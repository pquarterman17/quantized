"""WSxM ``.curves`` force-curve reader: synthetic files (no sample bytes), each
refusal, the registry, and a realdata check against an independent decode."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pytest

from quantized.io import registry
from quantized.io.wsxm_curves import import_wsxm_curves, is_wsxm_curves

CRLF = "\r\n"


def _header(first: str, sections: dict[str, dict[str, str]], size_pad: int = 0) -> bytes:
    """Header text whose ``Image header size`` equals its own byte length."""
    body = ""
    for name, entries in sections.items():
        body += f"{CRLF}[{name}]{CRLF}{CRLF}" + "".join(
            f"    {k}: {v}{CRLF}" for k, v in entries.items()
        )
    body += f"{CRLF}[Header end]{CRLF}{CRLF}"
    for width in range(1, 8):
        text = f"{first}{CRLF}Image header size: {'9' * width}{CRLF}"
        size = len((text + body).encode("latin-1")) + size_pad
        if len(str(size)) == width:
            return (f"{first}{CRLF}Image header size: {size}{CRLF}" + body).encode("latin-1")
    raise AssertionError


def _block(
    z: list[np.ndarray],
    y: list[np.ndarray],
    *,
    index: int = 1,
    n_curves: int = 2,
    ytext: str = "Amplitude [#y]",
    factor: str = "1 V",
    first_forward: str = "Yes",
    counts: tuple[int, ...] | None = None,
) -> bytes:
    n = len(z[0])
    nums = {f"Number of Points {k:04d}": str(c) for k, c in enumerate(counts or (n,) * len(z))}
    head = _header(
        "FZ curve file",
        {
            "Control": {
                "Acquisition point": "(0 nm, 1 nm)",
                "Index of this Curve": str(index),
                "Number of Curves in this serie": str(n_curves),
            },
            "General Info": {
                "Conversion Factor 00": factor,
                "Conversion Offset 00": "0 V",
                "Number of lines": str(len(z)),
                "Number of points": str(n),
                "X axis text": "Z [#x]",
                "X axis unit": "nm",
                "Y axis text": ytext,
                "Y axis unit": "V",
            },
            "Miscellaneous": {"First Forward": first_forward},
            "Number of Points": nums,
        },
    )
    cols = np.column_stack([c for pair in zip(z, y, strict=True) for c in pair]).astype("<f8")
    return head + cols.tobytes()


def _file(
    blocks: list[bytes], *, image_type: str = "double", rows: int = 3, cols: int = 4
) -> bytes:
    sections = {
        "General Info": {
            "Force constant": "5.5 N/m",
            "Acquisition time": "17/05/2024, 11:28:39.048",
            "Image Data Type": image_type,
            "Number of columns": str(cols),
            "Number of rows": str(rows),
        },
        "Control": {"Set Point": "-3.5 V"},
    }
    item = {"double": 8, "float": 4, "short": 2, "integer": 4}.get(image_type, 1)
    return (
        _header("WSxM file copyright UAM" + CRLF + "WSxM Lithography curves", sections)
        + bytes(rows * cols * item)
        + b"".join(blocks)
    )


def _lines(
    n: int = 6, shift: float = 0.0, seed: int = 0
) -> tuple[list[np.ndarray], list[np.ndarray]]:
    rng = np.random.default_rng(seed)
    zf = np.linspace(-10, 10, n)
    zb = zf + shift
    return [zf, zb], [rng.normal(size=n), rng.normal(size=n)]


def _write(tmp_path: Path, blocks: list[bytes], **kw: object) -> Path:
    p = tmp_path / "s.f.curves"
    p.write_bytes(_file(blocks, **kw))  # type: ignore[arg-type]
    return p


def test_shared_z_is_one_x_column(tmp_path: Path) -> None:
    z, y1 = _lines(seed=1)
    _, y2 = _lines(seed=2)
    p = _write(tmp_path, [_block(z[:1] * 2, y1, index=1), _block(z[:1] * 2, y2, index=2)])
    ds = import_wsxm_curves(p)
    assert list(ds.labels) == [
        "Amplitude 1 forward",
        "Amplitude 1 backward",
        "Amplitude 2 forward",
        "Amplitude 2 backward",
    ]
    assert list(ds.units) == ["V"] * 4
    assert ds.metadata["x_column_name"] == "Z" and ds.metadata["x_column_unit"] == "nm"
    np.testing.assert_array_equal(ds.time, z[0])
    np.testing.assert_array_equal(ds.values[:, 3], y2[1])
    assert ds.metadata["wsxm_force_constant"] == "5.5 N/m"
    assert ds.metadata["wsxm_set_point"] == "-3.5 V"
    assert "origin_column_names" not in ds.metadata


def test_own_z_per_line_is_kept_not_resampled(tmp_path: Path) -> None:
    z, y1 = _lines(shift=0.05, seed=1)
    _, y2 = _lines(shift=0.05, seed=2)
    p = _write(tmp_path, [_block(z, y1, index=1), _block(z, y2, index=2)])
    ds = import_wsxm_curves(p)
    assert list(ds.labels) == [
        "Amplitude 1 forward",
        "Amplitude 2 forward",
        "Z backward",
        "Amplitude 1 backward",
        "Amplitude 2 backward",
    ]
    np.testing.assert_array_equal(ds.time, z[0])
    np.testing.assert_array_equal(ds.values[:, 2], z[1])
    np.testing.assert_array_equal(ds.values[:, 4], y2[1])
    des = ds.metadata["column_designations"]
    assert des["Z backward"] == "X" and des["Amplitude 2 backward"] == "Y"
    assert ds.metadata["origin_column_names"] == list(ds.labels)
    assert any("own Z" in n for n in ds.metadata["notes"])


def test_first_forward_not_yes_names_lines(tmp_path: Path) -> None:
    z, y = _lines()
    p = _write(tmp_path, [_block(z[:1] * 2, y, n_curves=1, first_forward="No")])
    ds = import_wsxm_curves(p)
    assert list(ds.labels) == ["Amplitude 1 line 1", "Amplitude 1 line 2"]


@pytest.mark.parametrize("image_type", ["float", "short", "integer"])
def test_image_types_are_skipped(tmp_path: Path, image_type: str) -> None:
    z, y = _lines()
    ds = import_wsxm_curves(
        _write(tmp_path, [_block(z[:1] * 2, y, n_curves=1)], image_type=image_type)
    )
    np.testing.assert_array_equal(ds.values[:, 0], y[0])


def _refuses(tmp_path: Path, data: bytes, match: str) -> None:
    p = tmp_path / "bad.curves"
    p.write_bytes(data)
    with pytest.raises(ValueError, match=match):
        import_wsxm_curves(p)


def test_refusals(tmp_path: Path) -> None:
    z, y = _lines()
    good = _block(z[:1] * 2, y, n_curves=1)
    _refuses(tmp_path, b"hello", "not a WSxM")
    _refuses(tmp_path, _file([good], image_type="complex"), "data type")
    _refuses(tmp_path, _file([good])[:-5], "truncated")
    _refuses(tmp_path, _file([good]) + b"\x00" * 7, "expected 'FZ curve file'")
    _refuses(tmp_path, _file([good])[: len(_file([]))], "no FZ curve")
    _refuses(tmp_path, _file([good], rows=50, cols=50)[:300], "does not fit|truncated|header")
    _refuses(tmp_path, _file([_block(z[:1] * 2, y, n_curves=2)]), "declares")
    _refuses(tmp_path, _file([_block(z[:1] * 2, y, n_curves=1, factor="98 Hz")]), "conversion")
    _refuses(tmp_path, _file([_block(z[:1] * 2, y, n_curves=1, counts=(6, 5))]), "declared")
    two = [_block(z[:1] * 2, y, index=1), _block(z[:1] * 2, y, index=2, ytext="Phase [#y]")]
    _refuses(tmp_path, _file(two), "disagree")
    short = _lines(4)
    differ = [_block(z[:1] * 2, y, index=1), _block(short[0][:1] * 2, short[1], index=2)]
    _refuses(tmp_path, _file(differ), "differ in size")


def test_other_wsxm_files_are_not_curves(tmp_path: Path) -> None:
    p = tmp_path / "img.top"
    p.write_bytes(
        _header("WSxM file copyright UAM" + CRLF + "WSxM file copyright", {"General Info": {}})
    )
    assert not is_wsxm_curves(p)
    with pytest.raises(ValueError, match="not a curve series"):
        import_wsxm_curves(p)


def test_registry_routes_curves(tmp_path: Path) -> None:
    z, y = _lines()
    p = _write(tmp_path, [_block(z[:1] * 2, y, n_curves=1)])
    assert registry.resolve_parser(p) is import_wsxm_curves
    assert registry.is_recognised_data_name("a.f.CURVES")


_CORPUS = Path(__file__).resolve().parents[1].parent
_SAMPLES = [
    (ch, f"pycroscopy_WSxM1DReader_spectrocurve_0001_{ch}.f.curves")
    for ch in ("Amplitude", "Normalforce")
]


def _corpus_dir() -> Path | None:
    for anc in Path(__file__).resolve().parents:
        if (anc / "test-data" / "wsxm" / "afm").is_dir():
            return anc / "test-data" / "wsxm" / "afm"
    return None


@pytest.mark.realdata
@pytest.mark.parametrize(("channel", "name"), _SAMPLES)
def test_corpus_samples_match_independent_decode(channel: str, name: str) -> None:
    d = _corpus_dir()
    if d is None or not (d / name).is_file():
        pytest.skip("WSxM corpus absent")
    raw = (d / name).read_bytes()
    first = int(re.search(rb"Image header size: (\d+)", raw).group(1))  # type: ignore[union-attr]
    pos = first + 128 * 128 * 8
    cols: list[np.ndarray] = []
    zs: list[np.ndarray] = []
    for _ in range(5):
        m = int(
            re.match(rb"FZ curve file\r?\nImage header size: (\d+)", raw[pos : pos + 80]).group(1)
        )  # type: ignore[union-attr]
        a = np.frombuffer(raw, "<f8", 512 * 4, pos + m).reshape(512, 4)
        zs.append(a[:, [0, 2]])
        cols.append(a[:, [1, 3]])
        pos += m + 512 * 4 * 8
    assert pos == len(raw)
    ds = import_wsxm_curves(d / name)
    label = "Amplitude" if channel == "Amplitude" else "Normal force"
    assert ds.values.shape == (512, 11)
    assert ds.labels[0] == f"{label} 1 forward" and ds.labels[5] == "Z backward"
    assert set(ds.units[:5]) == {"V"} and ds.units[5] == "nm"
    np.testing.assert_array_equal(ds.time, zs[0][:, 0])
    np.testing.assert_array_equal(ds.values[:, 5], zs[0][:, 1])
    for k in range(5):
        np.testing.assert_array_equal(ds.values[:, k], cols[k][:, 0])
        np.testing.assert_array_equal(ds.values[:, 6 + k], cols[k][:, 1])
    assert ds.metadata["wsxm_force_constant"] == "5.33904 N/m"
