"""A JCAMP-DX file with several spectra: each one is imported."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io.registry import import_auto, import_auto_sheets


def _spectrum(title: str, data: str, units: str = "ABSORBANCE") -> str:
    return (
        f"##TITLE={title}\n##JCAMP-DX=4.24\n##DATA TYPE=INFRARED SPECTRUM\n##XUNITS=1/CM\n"
        f"##YUNITS={units}\n##XFACTOR=1.0\n##YFACTOR=0.5\n##XYPOINTS=(XY..XY)\n{data}\n##END=\n"
    )


def _file(tmp_path: Path, *spectra: str) -> Path:
    p = tmp_path / "compound.jdx"
    head = f"##TITLE=all\n##JCAMP-DX=4.24\n##DATA TYPE=LINK\n##BLOCKS={len(spectra)}\n"
    p.write_text(head + "".join(spectra) + "##END=\n", encoding="utf-8")
    return p


def test_every_spectrum_is_its_own_sheet_with_its_own_labels(tmp_path: Path) -> None:
    p = _file(
        tmp_path,
        _spectrum("film", "400 2\n500 4"),
        _spectrum("substrate", "600 6\n700 8\n800 10", units="TRANSMITTANCE"),
    )
    film, substrate = import_auto_sheets(p)
    assert [d.metadata["sheet_name"] for d in (film, substrate)] == ["film", "substrate"]
    np.testing.assert_array_equal(film.time, [400, 500])
    np.testing.assert_array_equal(substrate.time, [600, 700, 800])
    np.testing.assert_array_equal(np.asarray(substrate.values)[:, 0], [3, 4, 5])
    assert (film.labels, substrate.labels) == (("Absorbance",), ("Transmittance",))
    assert film.metadata["technique"] == substrate.metadata["technique"] == "spectroscopy"
    assert "notes" not in film.metadata
    np.testing.assert_array_equal(import_auto(p).time, film.time)  # the one-sheet path


@pytest.mark.parametrize("title", ["", "same"])
def test_blank_or_repeated_titles_are_numbered(tmp_path: Path, title: str) -> None:
    sheets = import_auto_sheets(_file(tmp_path, *[_spectrum(title, "1 2\n3 4")] * 2))
    assert [d.metadata["sheet_name"] for d in sheets] == ["Spectrum 1", "Spectrum 2"]


def test_a_damaged_later_spectrum_is_named_and_the_rest_kept(tmp_path: Path) -> None:
    good, bad = _spectrum("a", "1 2\n3 4"), _spectrum("b", "1 2\n3 x4")
    sheets = import_auto_sheets(_file(tmp_path, good, bad, _spectrum("c", "5 6\n7 8")))
    assert [d.metadata["sheet_name"] for d in sheets] == ["a", "c"]
    (note,) = sheets[0].metadata["notes"]
    assert note.startswith("'b' could not be read and was not imported")


def test_a_damaged_first_spectrum_still_fails(tmp_path: Path) -> None:
    p = _file(tmp_path, _spectrum("a", "1 2\n3 x4"), _spectrum("b", "1 2\n3 4"))
    with pytest.raises(ValueError, match="not a number"):
        import_auto_sheets(p)


def test_a_one_spectrum_file_is_unchanged(tmp_path: Path) -> None:
    (ds,) = import_auto_sheets(_file(tmp_path, _spectrum("only", "1 2\n3 4")))
    assert "sheet_name" not in ds.metadata and "notes" not in ds.metadata


@pytest.mark.parametrize(
    ("data_type", "xunits", "reverse"),
    [("NMR SPECTRUM", "PPM", True), ("INFRARED SPECTRUM", "1/CM", True),
     ("RAMAN SPECTRUM", "1/CM", False), ("UV/VIS SPECTRUM", "NANOMETERS", False)],
)
def test_shift_and_wavenumber_axes_open_high_to_low(
    tmp_path: Path, data_type: str, xunits: str, reverse: bool
) -> None:
    text = _spectrum("s", "1 2\n3 4").replace("INFRARED SPECTRUM", data_type)
    p = tmp_path / "one.jdx"
    p.write_text(text.replace("##XUNITS=1/CM", f"##XUNITS={xunits}"), encoding="utf-8")
    assert (import_auto(p).metadata.get("x_reversed") is True) is reverse
