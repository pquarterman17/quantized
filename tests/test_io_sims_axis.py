"""SIMS import: the x-axis unit/name and a two-row (names + units) header.

Synthetic fixtures shaped like vendor exports (a banner whose "Num of Cycles"
line contains the letters "um"; a raw-counts export with species names on one
row and "counts/sec" on the row below).
"""

from __future__ import annotations

import time
from pathlib import Path

import pytest

from quantized.io._sims_header import _unit_words
from quantized.io.sims import import_sims


def _write(tmp_path: Path, name: str, text: str) -> Path:
    p = tmp_path / name
    p.write_text(text, encoding="utf-8")
    return p


def test_paired_fixture_depth_unit_is_the_column_unit(fixtures_dir: Path) -> None:
    # Its units row says (nm); the banner's "Num of Cycles" must not read as "um".
    ds = import_sims(fixtures_dir / "sims_barrier.csv")
    assert ds.metadata["x_column_unit"] == "nm"


@pytest.mark.parametrize(
    ("banner", "depth_header", "unit"),
    [
        ("Num of Cycles,160", "Depth (nm)", "nm"),
        ("Sputtered area: 250x250 um", "Depth (nm)", "nm"),
        ("Num of Cycles,160", "Depth (um)", "um"),
        ("Num of Cycles,160", "Depth (microns)", "um"),
        ("Num of Cycles,160", "Depth", "nm"),
        ("Depth in um", "Depth", "um"),
    ],
)
def test_depth_unit_matches_whole_words_column_first(
    tmp_path: Path, banner: str, depth_header: str, unit: str
) -> None:
    header = f"{depth_header},H (atoms/cc),O (atoms/cc)"
    text = f"SIMS Lab\n{banner}\n{header}\n0,1e21,2e22\n1,2e21,3e22\n"
    ds = import_sims(_write(tmp_path, "p.csv", text))
    assert ds.metadata["x_column_unit"] == unit


def test_two_row_header_keeps_species_names_and_units(tmp_path: Path) -> None:
    text = (
        "SIMS Test Lab\nDrawn Curves,2\nNum of Cycles,3\n"
        "Cycle,30Si,27Al\n"
        ",counts/sec,counts/sec\n"
        "1,10,20\n2,11,21\n3,12,22\n"
    )
    ds = import_sims(_write(tmp_path, "raw.csv", text))
    assert ds.labels == ("Si", "Al")
    assert ds.units == ("counts/sec", "counts/sec")
    assert ds.metadata["x_column_name"] == "Cycle"
    assert ds.metadata["x_column_unit"] == ""
    assert ds.time.tolist() == [1.0, 2.0, 3.0]


def test_two_row_header_with_bare_parenthesised_units(tmp_path: Path) -> None:
    text = "SIMS\nDepth,H,O\n(nm),(atoms/cc),(atoms/cc)\n0,1e21,2e22\n1,2e21,3e22\n"
    ds = import_sims(_write(tmp_path, "u.csv", text))
    assert ds.labels == ("H", "O")
    assert ds.units == ("atoms/cc", "atoms/cc")
    assert ds.metadata["x_column_name"] == "Depth"
    assert ds.metadata["x_column_unit"] == "nm"


@pytest.mark.parametrize("banner", ["", "SIMS profile\n"])
def test_decimal_comma_semicolon_profile(tmp_path: Path, banner: str) -> None:
    # A European export: ';' delimiter, ',' decimal mark. It used to fail
    # ("need >=2 non-empty columns") or, under a banner line, split on the
    # commas and return garbage (depth 0,5 -> 0, a 'Col4' channel).
    text = banner + (
        "Depth (nm);H (atoms/cc);O (atoms/cc)\n"
        "0,5;1,2E+21;3,4E+22\n"
        "1,0;1,3E+21;3,5E+22\n"
        "1,5;1,4E+21;3,6E+22\n"
    )
    ds = import_sims(_write(tmp_path, "eu.csv", text))
    assert ds.labels == ("H", "O")
    assert ds.units == ("atoms/cc", "atoms/cc")
    assert ds.time.tolist() == pytest.approx([0.5, 1.0, 1.5])
    assert ds.values[:, 0].tolist() == pytest.approx([1.2e21, 1.3e21, 1.4e21])
    assert ds.values[:, 1].tolist() == pytest.approx([3.4e22, 3.5e22, 3.6e22])


@pytest.mark.parametrize(
    ("banner", "depth_header", "unit"),
    [
        ("Raster size: 250 um x 250 um", "Depth", "nm"),
        ("Analysis area 100 µm", "Depth", "nm"),
        ("Spot diameter,30,um", "Depth", "nm"),
        ("Sputtered 250x250 um", "Depth", "nm"),
        ("Raster 250 um\nDepth units: nm", "Depth", "nm"),
        ("Raster 250 um\nDepth in um", "Depth", "um"),
        ("Analysis region 100 um", "Depth", "nm"),
        ("Crater 250 um by 250 um", "Depth", "nm"),
        ("Primary beam: O2+; depth in um", "Depth", "um"),
        ("Depth scale in um (analyzed area 60%)", "Depth", "um"),
        ("Depth step size (um)", "Depth", "um"),
        ("Implant 1x1015 cm-2; depths in um", "Depth", "um"),
        ("Synthesized film - depth in um", "Depth", "um"),
        ("SIMS Depth Profile, raster 250 x 250 um", "Depth", "nm"),
        ("Raster 250 um, depth profile of Si", "Depth", "nm"),
        ("Depth resolution 2 nm, raster 200 um", "Depth", "nm"),
        ("Raster_Size: 250 um", "Depth", "nm"),
        ("SpotSize (um) = 30", "Depth", "nm"),
        ("FieldOfView 100 um", "Depth", "nm"),
        ("Raster 250 um, depth in nm", "Depth", "nm"),
        ("Units: um, analysis area 60 %", "Depth", "um"),
        ("Units (um) - spot 30", "Depth", "um"),
        ("X axis: um; raster 200", "Depth", "um"),
        ("Profile in um, crater measured by stylus", "Depth", "um"),
        ("Units: nm; raster 250 um", "Depth", "nm"),
        ("Depth/um, raster/um", "Depth", "um"),
        ("Depth in Å, raster 250 um", "Depth", "A"),
        ("Raster units: um", "Depth", "nm"),
        ("Raster size: 250, units: um", "Depth", "nm"),
        ("x: 250 um raster", "Depth", "nm"),
        ("Depth measured in microns; Raster 250 um", "Depth", "um"),
        ("Depth profile in um, spot 30 um", "Depth", "um"),
        ("Axis units: um; raster 250 um", "Depth", "um"),
        ("Depth of the crater in um", "Depth", "nm"),
        ("Depth profile with raster in um", "Depth", "nm"),
        ("SIMS", "Depth (m)", "m"),
        ("SIMS", "Depth (pm)", "pm"),
    ],
)
def test_the_size_of_the_raster_is_not_the_depth_unit(
    tmp_path: Path, banner: str, depth_header: str, unit: str
) -> None:
    path = tmp_path / "profile.csv"
    rows = "".join(f"{i * 10},1e18,1e22\n" for i in range(1, 6))
    path.write_text(
        f"SIMS\n{banner}\n{depth_header},B (atoms/cc),Si (atoms/cc)\n{rows}", encoding="utf-8"
    )
    assert import_sims(path).metadata["x_column_unit"] == unit


def test_two_isotopes_of_an_element_keep_their_mass_numbers(tmp_path: Path) -> None:
    path = tmp_path / "isotopes.csv"
    rows = "".join(f"{i},1,2,3,4,5\n" for i in range(5))
    path.write_text(
        "SIMS\nDepth (nm),10B (atoms/cc),11B (atoms/cc),28Si-,Si30-,75As\n" + rows,
        encoding="utf-8",
    )
    assert import_sims(path).labels == ("10B", "11B", "28Si", "Si30", "As")


def test_a_long_blank_run_in_a_banner_line_is_read_quickly() -> None:
    """Time grew with the square of the run (0.7 s for 8,000 blanks); the loose bound is a
    backstop for a run 25 times longer."""
    started = time.perf_counter()
    assert _unit_words("1" + " " * 200_000 + "a").startswith("1")
    assert time.perf_counter() - started < 20.0


def test_one_isotope_in_two_columns_keeps_its_name(tmp_path: Path) -> None:
    """Counts and concentration of the same species: nothing to tell apart."""
    path = tmp_path / "same.csv"
    rows = "".join(f"{i},1,2,3,4\n" for i in range(5))
    path.write_text(
        "SIMS\nDepth (nm),11B (counts),11B (atoms/cc),75As (counts),As75 (atoms/cc)\n" + rows,
        encoding="utf-8",
    )
    assert import_sims(path).labels == ("B", "B (2)", "As", "As (2)")
