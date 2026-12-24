"""Anasys AFM-IR ``.axz`` and EMSA/MAS ``.msa`` spectra: synthetic files, each
refusal, then the instrument corpus against the raw document."""

from __future__ import annotations

import base64
import gzip
import re
from pathlib import Path

import numpy as np
import pytest

from quantized.io import anasys_axz
from quantized.io.registry import import_auto, import_auto_sheets

# --- Anasys .axz ------------------------------------------------------------------


def _b64(values: list[float]) -> str:
    return base64.b64encode(np.array(values, dtype="<f4").tobytes()).decode("ascii")


AMP = [float("nan"), 1.5, 2.5, 3.5, 4.5]


def _spectrum(label: str = "Spot A", points: int = 5, start: str = "1000", extra: str = "") -> str:
    return f"""<IRRenderedSpectra><Label>{label}</Label><DataPoints>{points}</DataPoints>
      <StartWavenumber>1000</StartWavenumber><EndWavenumber>1016</EndWavenumber>
      <Location><X>1.5</X><Y>-2</Y></Location>
      <AttenuationBase64>{_b64([1, 1, 2, 2, 2])}</AttenuationBase64>
      <DataChannels Name="IR-Amplitude" DataChannel="a"><SampleBase64>{_b64(AMP)}</SampleBase64>
        <Start>{start}</Start><Resolution>0.25</Resolution></DataChannels>{extra}
      </IRRenderedSpectra>"""


def _axz(tmp_path: Path, inner: str, *, cut: int = 0, head: str = "") -> Path:
    text = (
        f'<?xml version="1.0" encoding="utf-16"?>{head}<Document DocType="IR" '
        f'xmlns="www.anasysinstruments.com"><RenderedSpectra>{inner}</RenderedSpectra></Document>'
    )
    path = tmp_path / "ir.axz"
    raw = gzip.compress(text.encode("utf-16"))
    path.write_bytes(raw[: len(raw) - cut])
    return path


def test_each_afm_ir_spectrum_is_a_dataset(tmp_path: Path) -> None:
    books = import_auto_sheets(_axz(tmp_path, _spectrum() + _spectrum("Spot B")))
    assert [b.metadata["sheet_name"] for b in books] == ["Spot A", "Spot B"]
    ds = books[0]
    assert ds.labels == ("IR-Amplitude", "Attenuation") and ds.units == ("", "")
    assert ds.time.tolist() == [1000, 1004, 1008, 1012, 1016]
    assert np.array_equal(ds.values[:, 0], AMP, equal_nan=True)
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Wavenumber", "cm^-1")
    assert ds.metadata["default_value_channels"] == [0]
    assert ds.metadata["x_reversed"] is True  # an infrared spectrum runs high to low


@pytest.mark.parametrize(
    ("inner", "options", "words"),
    [
        ("", {}, "holds no spectra, only images"),
        (_spectrum(points=9), {}, "another wavenumber axis"),
        (_spectrum(points=9, start=""), {}, "holds 5 values, the spectrum declares 9"),
        (_spectrum(start="990"), {}, "another wavenumber axis"),
        (_spectrum(), {"cut": 12}, "truncated"),
        (_spectrum(), {"head": "<!DOCTYPE x>"}, "DOCTYPE"),
    ],
)
def test_an_afm_ir_file_that_does_not_add_up_is_refused(
    tmp_path: Path, inner: str, options: dict[str, object], words: str
) -> None:
    with pytest.raises(ValueError, match=words):
        import_auto(_axz(tmp_path, inner, **options))  # type: ignore[arg-type]


def test_the_unpacked_size_is_bounded(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(anasys_axz, "MAX_XML_BYTES", 500)
    with pytest.raises(ValueError, match="over the import limit once unpacked"):
        import_auto(_axz(tmp_path, _spectrum()))


# --- EMSA/MAS .msa ----------------------------------------------------------------


def _msa(tmp_path: Path, data: str, **change: str) -> Path:
    head = {
        "FORMAT": "EMSA/MAS Spectral Data File",
        "TITLE": "test",
        "NPOINTS": "3.",
        "XUNITS": "eV",
        "YUNITS": "Counts",
        "DATATYPE": "Y",
        "XPERCHAN": "10.",
        "OFFSET": "200.",
        "XLABEL": "Energy",
        "BEAMKV   -kV": "120.0",
        **change,
    }
    text = "".join(f"#{k:<12}: {v}\n" for k, v in head.items())
    path = tmp_path / "s.msa"
    path.write_text(f"{text}#SPECTRUM    : Starts Here\n{data}", encoding="latin-1")
    return path


def test_y_data_sits_on_the_stated_axis(tmp_path: Path) -> None:
    ds = import_auto(_msa(tmp_path, "5.\n6.\n7.\n#ENDOFDATA   :\n"))
    assert ds.time.tolist() == [200, 210, 220] and ds.values[:, 0].tolist() == [5, 6, 7]
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Energy", "eV")
    assert ds.units == ("Counts",) and ds.metadata["technique"] == "spectroscopy"
    assert ds.metadata["emsa_header"]["BEAMKV"] == "120.0" and "notes" not in ds.metadata


def test_xy_data_is_read_as_pairs_and_a_wrong_count_is_noted(tmp_path: Path) -> None:
    ds = import_auto(
        _msa(
            tmp_path,
            "1.5, 9\n2.5, 8\n#ENDOFDATA : x\n",
            DATATYPE="XY",
            XUNITS="Energy Loss (eV)",
            YUNITS="Intensity",
        )
    )
    assert ds.time.tolist() == [1.5, 2.5] and ds.values[:, 0].tolist() == [9, 8]
    assert ds.metadata["x_column_unit"] == "eV"
    assert ds.labels == ("Intensity",) and ds.units == ("",)
    assert ds.metadata["notes"] == ["The header states 3 points; the file holds 2."]


@pytest.mark.parametrize(
    ("data", "change", "words"),
    [
        ("5.\n6.\n", {}, "cut off"),
        ("5.\nsix\n#ENDOFDATA :\n", {}, "not all numbers"),
        ("5.\n#ENDOFDATA :\n", {"DATATYPE": "Z"}, "unknown EMSA #DATATYPE"),
        ("5.\n#ENDOFDATA :\n", {"DATATYPE": "XY"}, "not whole points"),
        ("5.\n#ENDOFDATA :\n", {"XPERCHAN": "?"}, "no usable #XPERCHAN"),
    ],
)
def test_an_emsa_file_that_does_not_add_up_is_refused(
    tmp_path: Path, data: str, change: dict[str, str], words: str
) -> None:
    with pytest.raises(ValueError, match=words):
        import_auto(_msa(tmp_path, data, **change))


# --- the instrument corpus -----------------------------------------------------------


@pytest.mark.realdata
def test_corpus_afm_ir_spectra_match_the_document(corpus_dir: Path) -> None:
    path = next(p for p in (corpus_dir / "anasys").rglob("*.axz") if "PEA" in p.name)
    books = import_auto_sheets(path)
    text = gzip.decompress(path.read_bytes()).decode("utf-16")
    blocks = re.findall(r"<IRRenderedSpectra>.*?</IRRenderedSpectra>", text, re.DOTALL)
    assert len(blocks) == len(books) > 1
    for block, ds in zip(blocks, books, strict=True):
        first = re.search(r"<SampleBase64>(.*?)</SampleBase64>", block, re.DOTALL)
        assert first is not None
        raw = np.frombuffer(base64.b64decode(first.group(1)), "<f4")
        assert np.array_equal(ds.values[:, 0], raw.astype(float), equal_nan=True)
        assert np.allclose(np.diff(ds.time), 4.0)  # 0.25 points per cm^-1, as each channel states


@pytest.mark.realdata
def test_corpus_emsa_pairs_agree_with_the_stated_axis(corpus_dir: Path) -> None:
    files = sorted((corpus_dir / "emsa").rglob("*.msa"))
    assert files
    for path in files:
        ds = import_auto(path)
        head = ds.metadata["emsa_header"]
        axis = float(head["OFFSET"]) + float(head["XPERCHAN"]) * np.arange(ds.time.size)
        assert np.abs(ds.time - axis).max() < float(head["XPERCHAN"])
