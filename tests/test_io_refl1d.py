"""refl1d .dat parser: golden parity vs MATLAB + routing."""

from __future__ import annotations

import dataclasses
from collections.abc import Callable
from pathlib import Path

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io import import_auto
from quantized.io.refl1d import import_refl1d_dat, is_refl1d_dat


@pytest.mark.golden
def test_refl1d_profile_matches_matlab(
    fixtures_dir: Path,
    assert_golden: Callable[..., None],
) -> None:
    ds = import_refl1d_dat(fixtures_dir / "refl1d_nbau_profile.dat")
    # Units are compared in the header's own ASCII spelling (kept in
    # `header_units`); `.units` spells refl1d's Angstrom as Å -- see below.
    raw_units = tuple(ds.metadata["header_units"][1:])
    assert_golden(dataclasses.replace(ds, units=raw_units), "refl1d_nbau_profile_default.json")


def test_refl1d_angstrom_units_are_spelled_as_angstrom(fixtures_dir: Path) -> None:
    """refl1d writes Angstrom as "A" ("z (A)", "rho (1e-6/A2)"), which an axis
    title shows as amperes. The parser knows the convention, so it spells the
    unit Å; the header's ASCII stays in ``header_units``."""
    ds = import_refl1d_dat(fixtures_dir / "refl1d_nbau_profile.dat")
    assert ds.metadata["x_column_unit"] == "Å"
    assert ds.units == ("10⁻⁶ Å⁻²", "10⁻⁶ Å⁻²", "10⁻⁶ Å⁻²", "degrees")
    assert ds.metadata["header_units"] == ["A", "1e-6/A2", "1e-6/A2", "1e-6/A2", "degrees"]
    fit = import_refl1d_dat(fixtures_dir / "refl1d_refl_fit.dat")
    assert fit.metadata["x_column_unit"] == "Å⁻¹"
    assert fit.units[0] == "Å⁻¹"  # dQ


def test_refl1d_profile_structure(fixtures_dir: Path) -> None:
    ds = import_refl1d_dat(fixtures_dir / "refl1d_nbau_profile.dat")
    assert ds.metadata["x_column_name"] == "z"
    assert ds.labels == ("rho", "irho", "rhoM", "theta")


def test_registry_routes_refl1d_dat(fixtures_dir: Path) -> None:
    ds: DataStruct = import_auto(fixtures_dir / "refl1d_nbau_profile.dat")
    assert ds.metadata["parser_name"] == "import_refl1d_dat"


# ── sniffer: refl-fit exports whose column header follows # metadata lines ────


def test_sniffer_detects_refl_fit_below_preamble(fixtures_dir: Path) -> None:
    """The Q/R column header sits below '# intensity:' / '# background:' lines;
    the sniffer must scan every comment line, not just the first one."""
    assert is_refl1d_dat(fixtures_dir / "refl1d_refl_fit.dat") is True


def test_refl_fit_parses_q_r_columns(fixtures_dir: Path) -> None:
    ds = import_refl1d_dat(fixtures_dir / "refl1d_refl_fit.dat")
    assert ds.metadata["x_column_name"] == "Q"
    assert ds.metadata["x_column_unit"] == "Å⁻¹"
    assert ds.labels == ("dQ", "R", "dR", "theory", "fresnel")
    # Header key/value preamble is captured as float metadata.
    assert ds.metadata["intensity"] == pytest.approx(1.04776102038159)
    assert ds.metadata["background"] == pytest.approx(0.0)
    assert ds.n_points == 5


def test_refl_fit_routes_through_registry(fixtures_dir: Path) -> None:
    ds: DataStruct = import_auto(fixtures_dir / "refl1d_refl_fit.dat")
    assert ds.metadata["parser_name"] == "import_refl1d_dat"


def test_sniffer_rejects_qd_header_dat(fixtures_dir: Path) -> None:
    """A QD '[Header]' .dat must never be claimed by the refl1d sniffer."""
    qd = fixtures_dir / "_sniffer_qd_probe.dat"
    qd.write_text("[Header]\nTITLE,foo\n[Data]\n1,2,3\n", encoding="latin-1")
    try:
        assert is_refl1d_dat(qd) is False
    finally:
        qd.unlink()


def test_sniffer_word_boundary_no_rhodium_false_positive(tmp_path: Path) -> None:
    """A PPMS comment mentioning 'rhodium' (contains 'rho') or prose with stray
    q/r letters must NOT be claimed by the refl1d sniffer (was a substring match
    that mis-routed PPMS files)."""
    f = tmp_path / "ppms_rhodium.dat"
    f.write_text(
        "# PPMS measurement with rhodium thermometer, quick readout\n"
        "Magnetic Field (Oe),Moment (emu),Temperature (K)\n"
        "100,0.5,300\n200,0.6,300\n",
        encoding="latin-1",
    )
    assert is_refl1d_dat(f) is False
    ds = import_auto(f)  # routes to the PPMS parser instead
    assert ds.metadata["parser_name"] == "import_ppms"


def test_refl1d_ragged_row_padded_with_nan(tmp_path: Path) -> None:
    """A truncated/ragged data row must pad to NaN, not crash np.asarray."""
    f = tmp_path / "ragged.dat"
    f.write_text(
        "# z (A) rho (1e-6/A2) irho (1e-6/A2)\n"
        "0.0 1.0 0.0\n"
        "1.0 2.0\n"  # missing third column
        "2.0 1.5 0.0\n",
        encoding="latin-1",
    )
    ds = import_refl1d_dat(f)
    assert ds.n_points == 3
    assert ds.values.shape == (3, 2)
    assert np.isnan(ds.values[1, 1])  # the missing irho -> NaN


def test_refl1d_single_column_raises(tmp_path: Path) -> None:
    """A single-column file would yield a 0-channel DataStruct; raise instead."""
    f = tmp_path / "onecol.dat"
    f.write_text("# z (A)\n0.0\n1.0\n2.0\n", encoding="latin-1")
    with pytest.raises(ValueError, match="at least 2 columns"):
        import_refl1d_dat(f)


def test_layer_table_numbers_its_rows(tmp_path: Path) -> None:
    # Thickness repeats and is not sorted: curves drawn against it meant nothing.
    f = tmp_path / "fit-slabs.dat"
    f.write_text(
        "# thickness (A) interface (A) rho (1e-6/A^2) irho (1e-6/A^2)\n"
        "0 19.9 3.53 0\n54.2 5.3 5.61 0\n39.8 5.3 4.16 0\n0 0 0 0\n"
    )
    ds = import_refl1d_dat(f)
    assert ds.time.tolist() == [1, 2, 3, 4]
    assert ds.labels == ("thickness", "interface", "rho", "irho")
    assert ds.units[:2] == ("Å", "Å")
    assert ds.values[:, 0].tolist() == [0, 54.2, 39.8, 0]
    assert ds.metadata["x_column_name"] == "Layer"
    assert ds.metadata["x_column_unit"] == ""
    assert ds.metadata["default_value_channels"] == [2, 3]
    assert ds.metadata["default_trace"] == "Scatter"


_REFL_HEAD = (
    "# intensity: 0.8627\n# background: 0.0\n"
    "#  Q (1/A)  dQ (1/A)  R  dR  theory  fresnel\n"
)
_REFL_ROWS = "0.01 0.001 0.9 0.01 0.85 0.86\n0.02 0.001 0.8 0.01 0.8 0.86\n"


def test_refl1d_refl_dat_records_the_intensity_and_background_the_fit_used(tmp_path: Path) -> None:
    """The header's beam intensity is what the workspace starts its scale from, so a `-refl.dat`
    must carry it in the metadata the same way the NCNR `.datA` reader does."""
    from quantized.io.ncnr_polarized import import_ncnr_dat

    flat = tmp_path / "s-refl.dat"
    flat.write_text(_REFL_HEAD + _REFL_ROWS, encoding="utf-8")
    cross = tmp_path / "s-refl.datA"
    cross.write_text(_REFL_HEAD + _REFL_ROWS, encoding="utf-8")
    for ds in (import_refl1d_dat(flat), import_ncnr_dat(cross)):
        assert ds.metadata["intensity"] == pytest.approx(0.8627)
        assert ds.metadata["background"] == 0.0
        assert tuple(ds.labels[:3]) == ("dQ", "R", "dR")


def test_refl1d_refl_dat_without_an_intensity_line_has_none(tmp_path: Path) -> None:
    path = tmp_path / "s-refl.dat"
    path.write_text(_REFL_HEAD.split("\n", 2)[2] + _REFL_ROWS, encoding="utf-8")
    assert "intensity" not in import_refl1d_dat(path).metadata
