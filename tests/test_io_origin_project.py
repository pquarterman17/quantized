"""Origin project (.opj / .opju) reader — M1 worksheet-data decode.

Two layers:
  * a **synthetic** CPY fixture built in-test (no private data) that exercises the
    block-framing walker + column decoder in CI;
  * a **realdata**-marked check against the local Origin corpus (auto-skips where
    the corpus is absent, e.g. CI) pinning a couple of decoded values as
    regression anchors.

Format: see docs/origin_project_format.md.
"""

from __future__ import annotations

import csv
import json
import re
import struct
from collections import OrderedDict
from pathlib import Path

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.datastruct import DataStruct
from quantized.io.origin_project import (
    OriginProjectError,
    drop_empty_library_books,
    read_origin_project,
)
from quantized.io.registry import import_auto, resolve_parser

# ── synthetic CPY .opj builder ────────────────────────────────────────────────


def _block(payload: bytes) -> bytes:
    """One CPY block: <uint32 size LE><0x0A><payload><0x0A>."""
    return struct.pack("<I", len(payload)) + b"\n" + payload + b"\n"


def _zero() -> bytes:
    """A section-spacer block (size 0, no payload)."""
    return struct.pack("<I", 0) + b"\n"


def _data(values: list[float]) -> bytes:
    """A column data block: 10-byte <uint16 mask=0><float64> records."""
    return _block(b"".join(b"\x00\x00" + struct.pack("<d", v) for v in values))


def _text_data(strings: list[str], *, tag: int = 0x01) -> bytes:
    """A column data block: 10-byte <uint16 mask><value> records where the
    8-byte value area holds a NUL-terminated string + a tag byte (0x00 or
    0x01) + zero padding — the inline-text "Text & Numeric" shape
    `decode_inline_text` recognizes (plan item 4)."""
    records = bytearray()
    for s in strings:
        raw = s.encode("latin1")
        if len(raw) > 6:
            raise ValueError("inline text must fit <string><NUL><tag> in 8 bytes")
        value = raw + b"\x00" + bytes([tag]) + b"\x00" * (8 - len(raw) - 2)
        records += b"\x00\x00" + value
    return _block(bytes(records))


def _report_data(strings: list[str], *, width: int | None = None) -> bytes:
    """A column data block: Origin's report-sheet record shape --
    ``<uint16 mask=1><NUL-terminated string><zero padding>`` at a WIDTH
    reserved uniformly for the whole column (unlike the double/inline-text
    10-byte record) — the `decode_report_strings` shape (plan item 4's
    `decode_inline_text` overflow residue, e.g. a FitLinear/NLFit report
    sheet's ``"cell://Parameters.Slope.Value"`` reference columns).

    ``width`` defaults to the minimal fit; the walker that dispatches a data
    block to the numeric/text/report decoders only recognizes it as DATA (not
    a column-HEADER block) when its total byte size is a multiple of 10 (a
    property real report sheets happen to satisfy — every width/row-count
    combination in the corpus multiplies out evenly) — pass an explicit
    ``width`` when the minimal one doesn't, same as a real file would need a
    compatible row count.
    """
    w = width if width is not None else 2 + max((len(s) for s in strings), default=0) + 1
    records = bytearray()
    for s in strings:
        raw = s.encode("latin1")
        records += b"\x01\x00" + raw + b"\x00" * (w - 2 - len(raw))
    return _block(bytes(records))


def _header(name: str) -> bytes:
    """A column-header block carrying '<book>_<col>\\0'; size kept off a /10 so the
    walker classifies it as a header, not data."""
    payload = b"\x00" * 40 + name.encode("latin1") + b"\x00" + b"\x00" * 6
    if len(payload) % 10 == 0:
        payload += b"\x00"
    return _block(payload)


def _synthetic_opj() -> bytes:
    """A minimal valid CPYA project: Book1 with column A (x) and B (y)."""
    return (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)  # file-header block (content irrelevant here)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("Book1_B") + _data([10.0, 20.0, 30.0])
    )


def _write(tmp_path: Path, name: str, data: bytes) -> Path:
    p = tmp_path / name
    p.write_bytes(data)
    return p


# ── synthetic decode (runs in CI) ─────────────────────────────────────────────


def test_registry_resolves_origin_extensions(tmp_path) -> None:
    for ext in (".opj", ".opju", ".OPJ", ".OpjU"):  # resolve lowercases the suffix
        f = _write(tmp_path, f"p{ext}", b"\x00\x00")
        assert resolve_parser(f) is read_origin_project


def test_decodes_worksheet_data_from_a_synthetic_opj(tmp_path) -> None:
    ds = import_auto(_write(tmp_path, "synth.opj", _synthetic_opj()))
    # column A → x (time); column B → the single value column.
    assert list(ds.time) == [1.0, 2.0, 3.0]
    assert ds.values.shape == (3, 1)
    assert list(ds.values[:, 0]) == [10.0, 20.0, 30.0]
    assert ds.labels == ("B",)
    assert ds.metadata["source_format"] == "origin_opj"
    assert ds.metadata["origin_book"] == "Book1"
    assert ds.metadata["origin_books"] == [
        {"name": "Book1", "long_name": "Book1", "ncols": 2, "nrows": 3}
    ]


def _window_header(book: str) -> bytes:
    """A worksheet window-header block: 00 00 <Book> 00 …, >=150 B."""
    payload = b"\x00\x00" + book.encode() + b"\x00"
    payload += b"\x00" * (165 - len(payload))  # not a multiple of 10
    return _block(payload)


def _prop_block(short: str, designation: int, *, flavor: int = 0x0B) -> bytes:
    """A 519-byte column-property block (designation@0x11, short name@0x12).

    ``flavor`` (byte 0x06) is ``0x0B`` by default -- a formula/derived column
    or a report-sheet column; a plain, never-recalculated sheet-1 column uses
    ``0x09`` instead (both are real column-property blocks; see
    `windows._is_column_block`)."""
    p = bytearray(519)
    p[0x06] = flavor
    p[0x11] = designation
    p[0x12 : 0x12 + len(short) + 1] = short.encode() + b"\x00"
    p[0x25] = 0x21
    return _block(bytes(p))


def _label_block(long_name: str, unit: str) -> bytes:
    payload = f"{long_name}\r\n{unit}".encode() + b"\x00"
    if len(payload) % 10 == 0:
        payload += b"\x00"
    return _block(payload)


def _sheet_header(name: str) -> bytes:
    """A per-sheet/per-layer sub-header: fixed 365 B, carrying NUL-terminated
    ``Pd<Name>`` at offset 0xD0 -- the real sheet-boundary signal (report-sheet
    leak fix). One appears at the start of every worksheet sheet; the *second*
    one inside a window's span marks the start of sheet 2+ (a report/curve
    sheet auto-added by FitLinear/NLFit, e.g.), which must never pollute the
    primary sheet's column mapping."""
    p = bytearray(365)  # matches the real corpus sheet/layer sub-header size
    p[0xD0 : 0xD0 + 2] = b"Pd"
    p[0xD0 + 2 : 0xD0 + 2 + len(name) + 1] = name.encode() + b"\x00"
    return _block(bytes(p))


def test_windows_section_supplies_names_units_and_x_designation(tmp_path) -> None:
    data = (
        _synthetic_opj()
        + _zero()
        + _window_header("Book1")
        + _prop_block("A", 3)  # designation X
        + _label_block("Field", "Oe")
        + _prop_block("B", 0)  # designation Y
        + _label_block("Moment", "emu")
    )
    ds = import_auto(_write(tmp_path, "named.opj", data))
    assert ds.labels == ("Moment",)
    assert ds.units == ("emu",)
    assert ds.metadata["x_column_long"] == "Field"
    assert ds.metadata["x_unit"] == "Oe"
    # Canonical downstream key (plot + .ogs export read `x_column_unit`), mirrors
    # `x_unit` so the x-axis unit isn't silently blank on Origin-project plots.
    assert ds.metadata["x_column_unit"] == "Oe"
    assert ds.metadata["column_designations"] == {"A": "X", "B": "Y"}
    # value-channel letters in channel order (curve->column binding support)
    assert ds.metadata["x_column_name"] == "A"
    assert ds.metadata["origin_column_names"] == ["B"]
    # data itself is unchanged by the metadata
    assert list(ds.time) == [1.0, 2.0, 3.0]
    assert list(ds.values[:, 0]) == [10.0, 20.0, 30.0]


def test_windows_section_multi_book_names_stay_isolated(tmp_path) -> None:
    """Plan item 19 gap fill: two books' windows-section metadata land in
    separate BookMeta entries with no cross-book bleed -- previously only
    exercised implicitly via the real multi-book corpus (Moke/XRD)."""
    data = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 32) + _zero()
        + _header("Alpha_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Alpha_B") + _data([10.0, 20.0])
        + _zero()
        + _header("Beta_A") + _data([3.0, 4.0, 5.0])
        + _zero()
        + _header("Beta_B") + _data([30.0, 40.0, 50.0])
        + _zero()
        + _window_header("Alpha")
        + _prop_block("A", 3) + _label_block("Time", "s")
        + _prop_block("B", 0) + _label_block("Signal", "V")
        + _zero()
        + _window_header("Beta")
        + _prop_block("A", 3) + _label_block("Cycle", "n")
        + _prop_block("B", 0) + _label_block("Count", "counts")
    )
    from quantized.io.origin_project import read_origin_books
    from quantized.io.origin_project.windows import window_metadata

    meta = window_metadata(data)
    assert set(meta) == {"Alpha", "Beta"}
    assert meta["Alpha"].columns["B"].long_name == "Signal"
    assert meta["Alpha"].columns["B"].unit == "V"
    assert meta["Beta"].columns["B"].long_name == "Count"
    assert meta["Beta"].columns["B"].unit == "counts"

    path = _write(tmp_path, "multi.opj", data)
    books = {b.metadata["origin_book"]: b for b in read_origin_books(path)}
    assert books["Alpha"].labels == ("Signal",)
    assert books["Alpha"].units == ("V",)
    assert books["Beta"].labels == ("Count",)
    assert books["Beta"].units == ("counts",)


def test_windows_section_multi_sheet_guard_keeps_only_primary_sheet() -> None:
    """Plan item 19 gap fill: a window whose block stream repeats a short
    column name (sheet 2 restarting at column A) stops mapping after the
    primary sheet -- the repeated-short guard in `window_metadata` (the
    boundary item 5 relies on), previously only exercised via Moke.opj's
    fit-table sheets (realdata). No `_sheet_header` marker here on purpose:
    this pins the *fallback* path for containers with no such marker (the
    real signal is covered by
    `test_windows_section_report_sheet_never_leaks_into_primary_mapping`)."""
    data = (
        b"CPYA 4.3380 188 W64 #\n"
        + _window_header("Book4")
        + _prop_block("A", 3) + _label_block("Field", "Oe")
        + _prop_block("B", 0) + _label_block("Moment", "emu")
        # sheet 2 restarts at column A -- must NOT overwrite the primary mapping
        + _prop_block("A", 3) + _label_block("FitX", "")
        + _prop_block("B", 0) + _label_block("FitY", "")
    )
    from quantized.io.origin_project.windows import window_metadata

    book = window_metadata(data)["Book4"]
    assert book.columns["A"].long_name == "Field"  # sheet-1 name preserved
    assert book.columns["B"].long_name == "Moment"
    assert set(book.columns) == {"A", "B"}  # sheet 2's columns never added/overwritten


def test_windows_section_report_sheet_never_leaks_into_primary_mapping() -> None:
    """The report-sheet-leak bug (Moke.opj Book4): a workbook with a real
    data sheet (Sheet1) followed by a FitLinear-style report sheet whose own
    property/label blocks (mostly ``disregard``-designated, "Input X Data
    Source"/"Notes"/"Range"-style labels) must never reach the primary
    mapping -- even though the report sheet also restarts lettering at "A"
    and shares the 0x0B property-block byte with a formula column, so the
    repeated-short fallback alone is not an early-enough signal (see the
    module docstring). The `_sheet_header` ("Pd<Name>") marker between the
    two sheets is what stops collection immediately, before the report
    sheet's first property block is ever seen. Sheet1's columns use the
    ``0x09`` storage flavour (the common case measured on Moke.opj -- 14/15
    of a real sheet's columns), the report sheet's use ``0x0B`` (every
    report-sheet column does, real corpus measurement) -- reproducing both
    root causes of the original bug at once: without the broadened
    ``_is_column_block`` byte check, Sheet1's own columns would be invisible
    and the report sheet's would be mistaken for the primary mapping."""
    data = (
        b"CPYA 4.3380 188 W64 #\n"
        + _window_header("Book4")
        + _sheet_header("Sheet1")
        + _prop_block("A", 3, flavor=0x09) + _label_block("H", "Oe")
        + _prop_block("B", 0, flavor=0x09) + _label_block("Kerr Signal", "(mdeg)")
        # sheet 2: an auto-generated report sheet -- restarts at "A", mostly
        # 'disregard' designated, with report-style labels (never the truth
        # for Sheet1's real columns A/B).
        + _sheet_header("FitLinear1")
        + _prop_block("A", 1, flavor=0x0B) + _label_block("Input X Data Source", "")
        + _prop_block("B", 1, flavor=0x0B) + _label_block("Input Y Data Source", "")
        + _prop_block("C", 1, flavor=0x0B) + _label_block("Range", "")
        + _prop_block("D", 1, flavor=0x0B) + _label_block("Notes", "")
    )
    from quantized.io.origin_project.windows import window_metadata

    book = window_metadata(data)["Book4"]
    assert book.columns["A"].long_name == "H"
    assert book.columns["A"].unit == "Oe"
    assert book.columns["A"].designation == "X"
    assert book.columns["B"].long_name == "Kerr Signal"
    assert book.columns["B"].designation == "Y"
    # neither the report sheet's columns C/D nor its 'disregard' bleed into A/B
    assert set(book.columns) == {"A", "B"}
    assert all(c.designation != "disregard" for c in book.columns.values())
    assert all(
        "Input" not in c.long_name and "Notes" not in c.long_name for c in book.columns.values()
    )


def test_read_origin_books_returns_every_workbook(tmp_path) -> None:
    data = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 32) + _zero()
        + _header("Alpha_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Alpha_B") + _data([5.0, 6.0])
        + _zero()
        + _header("Beta_A") + _data([7.0, 8.0, 9.0])
    )
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_write(tmp_path, "two.opj", data))
    assert [b.metadata["origin_book"] for b in books] == ["Alpha", "Beta"]
    assert list(books[0].time) == [1.0, 2.0]
    assert list(books[0].values[:, 0]) == [5.0, 6.0]
    assert books[1].values.shape == (3, 0)  # single-column book: X only
    # shared inventory on every book
    assert [i["name"] for i in books[1].metadata["origin_books"]] == ["Alpha", "Beta"]


def test_ragged_columns_pad_with_nan(tmp_path) -> None:
    data = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 8) + _zero()
        + _header("B_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("B_B") + _data([9.0])  # shorter → padded to len 3
    )
    ds = import_auto(_write(tmp_path, "ragged.opj", data))
    assert ds.values.shape == (3, 1)
    assert ds.values[0, 0] == 9.0
    assert np.isnan(ds.values[1, 0]) and np.isnan(ds.values[2, 0])


def test_non_cpya_opj_raises_actionable_guidance(tmp_path) -> None:
    with pytest.raises(OriginProjectError) as exc:
        # binary but not CPYA (a plain-text file gets its own message:
        # test_io_origin_not_a_project.py)
        import_auto(_write(tmp_path, "bogus.opj", b"\x00\x01not an origin file"))
    msg = str(exc.value)
    assert "bogus.opj" in msg and "Origin Viewer" in msg and "CSV" in msg


def test_opju_still_guides_until_m2(tmp_path) -> None:
    with pytest.raises(OriginProjectError) as exc:
        import_auto(_write(tmp_path, "recent.opju", b"CPYUA 4.3380 188"))
    assert "recent.opju" in str(exc.value) and "Origin Viewer" in str(exc.value)


def test_error_is_a_valueerror_so_the_route_maps_it_to_422() -> None:
    assert issubclass(OriginProjectError, ValueError)


# ── realdata (skips in CI / where the corpus is absent) ───────────────────────




_CORPUS = origin_corpus_dir()
_GT = _CORPUS / "specimens" / "ground_truth"


def _needs(*names: str) -> pytest.MarkDecorator:
    """Skip unless every named project is in the local Origin corpus.

    Keyed on the FILES, not the corpus directory: ``test-data/origin`` can
    exist while holding only other material (the public specimen corpus
    under ``public/``), and a guard that checks the directory then runs the
    test straight into a FileNotFoundError.
    """
    missing = [n for n in names if not has_project(_CORPUS / n)]
    return pytest.mark.skipif(
        bool(missing), reason=f"not in the local Origin corpus: {', '.join(missing)}"
    )


@pytest.mark.realdata
@_needs("Moke.opj")
def test_realdata_moke_field_ramp() -> None:
    ds = import_auto(_CORPUS / "Moke.opj")
    # the largest MOKE book's X column is the field sweep, first point ≈ -6796.22 Oe
    assert ds.time[0] == pytest.approx(-6796.22, abs=0.1)
    assert np.isfinite(ds.time).sum() > 100  # most of the ramp is real (empties → NaN)
    assert ds.values.shape[1] >= 1


@pytest.mark.realdata
@_needs("Moke.opj")
def test_realdata_moke_all_books_recovered() -> None:
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_CORPUS / "Moke.opj")
    names = [b.metadata["origin_book"] for b in books]
    assert len(books) >= 5 and len(set(names)) == len(names)
    # book display titles (sample names) recovered
    assert any("MnN" in b.metadata["origin_book_long"] for b in books)


@pytest.mark.realdata
@pytest.mark.skipif(
    not (_CORPUS / "MnN_Diffusion_PNR.opj").exists(), reason="MnN_Diffusion_PNR.opj not in corpus"
)
def test_realdata_mnn_diffusion_column_unit_richtext_translated() -> None:
    """Owner repro anchor (2026-07-09): the "Nuclear SLD" books' column Unit
    is stored as the literal LabTalk escape ``10\\+(-6) A\\+(-2)`` (byte-hex
    verified: a plain ASCII 'A', not an Angstrom ring — an authoring
    inconsistency in the source project, not a decode bug; some sibling books
    instead use the proper ``\\(197)`` char-code escape and read "Å"). Either
    way, no raw backslash escape may ever reach `.units`/`x_unit`/
    `x_column_unit` — this was leaking verbatim before the column-metadata
    richtext fix (`opj._build_book`)."""
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_CORPUS / "MnN_Diffusion_PNR.opj")
    seen_units = {u for ds in books for u in ds.units}
    assert "10⁻⁶ A⁻²" in seen_units
    assert "A⁻¹" in seen_units
    assert not any("\\" in u for ds in books for u in ds.units)
    assert not any("\\" in lbl for ds in books for lbl in ds.labels)
    assert not any(
        "\\" in str(ds.metadata.get(k, ""))
        for ds in books
        for k in ("x_unit", "x_column_unit", "x_column_long", "origin_book_long")
    )


@pytest.mark.realdata
@_needs("Moke.opj")
def test_realdata_moke_book4_sheet1_metadata_matches_ground_truth() -> None:
    """Regression pin for the report-sheet leak bug: Book4 is a 3-sheet
    workbook (Sheet1 real data / FitLinear1 report / FitLinearCurve1 curve
    table) whose windows-section block stream used to bleed FitLinear1's
    property/label blocks into Sheet1's mapping (mostly 'disregard'
    designations, "Input X Data Source"/"Notes"-style labels), because most
    of Sheet1's own property blocks use the 0x09 storage-flavour byte the old
    ``==0x0B``-only detector silently dropped. Checked against Origin's own
    export (``ground_truth/Moke/index.json`` -> ``books[Book4].sheets[0]``,
    "Sheet1") -- every one of the 15 real columns' long name/unit, by letter,
    plus the designation recovered straight from the property blocks (the
    oracle has no designation field, so that part is cross-checked against
    the "H" field-axis long name instead: every column named "H" is the
    sweep's X column, 4 of them -- A/C/E/I)."""
    import json

    from quantized.io.origin_project.windows import window_metadata

    gt_path = _GT / "Moke" / "index.json"
    if not gt_path.exists():
        pytest.skip("Moke ground-truth index.json not present")
    index = json.loads(gt_path.read_text(encoding="utf-8"))
    book4 = next(b for b in index["books"] if b["book"] == "Book4")
    sheet1 = book4["sheets"][0]
    assert sheet1["sheet"] == "Sheet1" and len(sheet1["columns"]) == 15

    columns = window_metadata((_CORPUS / "Moke.opj").read_bytes())["Book4"].columns
    assert set(columns) == {c["dataset"] for c in sheet1["columns"]}  # never FitLinear1's letters
    for col in sheet1["columns"]:
        letter = col["dataset"]
        assert columns[letter].long_name == col["long_name"], f"column {letter} long_name"
        assert columns[letter].unit == col["unit"], f"column {letter} unit"

    field_axis = {c["dataset"] for c in sheet1["columns"] if c["long_name"] == "H"}
    assert field_axis == {"A", "C", "E", "I"}
    assert {k for k, v in columns.items() if v.designation == "X"} == field_axis
    assert all(v.designation != "disregard" for v in columns.values())


@pytest.mark.realdata
@_needs("XRD.opj")
def test_realdata_xrd_column_names_units_from_windows_section() -> None:
    """The windows-section metadata (RE item 1) reaches the DataStruct.

    Expectations pinned against the live-Origin COM oracle for the 2026-07-06
    corpus file (``ground_truth/XRD/index.json``): the primary book is Book6
    (A = X "#Theta" — the long name really is the literal string "#Theta" —
    B = Y "I", C = Y "dI", all unitless), while Book2 carries the units
    ("2Theta"/"Degrees", "Intensity"/"arb. units")."""
    ds = import_auto(_CORPUS / "XRD.opj")
    assert ds.metadata["x_column_long"] == "#Theta"
    assert ds.metadata["x_unit"] == ""
    assert ds.labels[0] == "I"
    assert ds.metadata["column_designations"]["A"] == "X"
    # long book names (source filenames) recovered from window headers
    assert any(
        b["long_name"] != b["name"] for b in ds.metadata["origin_books"]
    )
    # unit decoding still covered: Book2 is the unit-carrying book
    from quantized.io.origin_project import read_origin_books

    b2 = next(
        b
        for b in read_origin_books(_CORPUS / "XRD.opj")
        if b.metadata["origin_book"] == "Book2"
    )
    assert b2.metadata["x_column_long"] == "2Theta"
    assert b2.metadata["x_unit"] == "Degrees"
    assert b2.labels[0] == "Intensity"
    assert b2.units[0] == "arb. units"


@pytest.mark.realdata
@_needs("XRD.opj")
def test_realdata_xrd_two_theta_scan() -> None:
    ds = import_auto(_CORPUS / "XRD.opj")
    # a fine θ–2θ scan (Book6, oracle nrows 21154): X starts at 10° and
    # increases monotonically to 120° with no junk cells. (The NaN-sentinel
    # tail behaviour the pre-2026-07-06 corpus file pinned here is covered by
    # the synthetic garbage-cell tests below.)
    assert ds.time[0] == pytest.approx(10.0, abs=0.05)
    assert ds.time.shape[0] == 21154
    real = ds.time[np.isfinite(ds.time)]
    assert (np.diff(real) > 0).all()
    assert real[-1] == pytest.approx(120.0, abs=0.05)


@pytest.mark.realdata
@_needs("Moke.opj", "XRD.opj")
def test_realdata_figures_extracted_as_plot_states() -> None:
    """Plan items 12/13: graph windows -> plot-state snapshots. Multi-layer
    windows (item 36) now yield one dict PER LAYER -- Moke has 12 reachable
    graph windows totaling 17 layers (Graph4/Graph7 have 2 each, Graph10 --
    the union of Graph7's + Graph4's layers -- has 4; every other window is
    single-layer)."""
    from quantized.io.origin_project.figures import extract_figures

    xrd = extract_figures((_CORPUS / "XRD.opj").read_bytes())
    # 9 real graph windows, all single-layer (oracle: ground_truth/XRD).
    assert len(xrd) == 9
    assert all(f["layer"] == 1 for f in xrd)
    assert {f["name"] for f in xrd} == {
        "Si-YIG-Co", "Pt311Phi", "Pt1112th-w", "Graph1", "Graph2",
        "Graph3", "Graph4", "Graph5", "Si-YIG-Py",
    }
    f = next(x for x in xrd if x["name"] == "Si-YIG-Co")
    assert (f["x_from"], f["x_to"]) == (20.0, 90.0)
    assert f["y_log"] is True and f["x_log"] is False  # log-intensity XRD plot
    assert any("Pt(111)" in a for a in f["annotations"])  # peak label survives
    g3 = next(x for x in xrd if x["name"] == "Graph3")
    assert any("Si (004)" in a for a in g3["annotations"])
    # linear-Y windows read linear, log-Y windows read log (oracle y type 1/2)
    by_name = {x["name"]: x for x in xrd}
    assert by_name["Graph4"]["y_log"] is False
    assert by_name["Graph2"]["y_log"] is True

    moke = extract_figures((_CORPUS / "Moke.opj").read_bytes())
    assert len(moke) == 17  # 12 windows, 5 of them carrying a 2nd/3rd/4th layer
    g = next(x for x in moke if x["name"] == "Graph3")
    assert g["layer"] == 1
    assert g["x_from"] == -7000.0 and g["x_to"] == 7000.0  # field-symmetric loop
    # the Y-scale flag (`_y_scale_flag`, isolated 2026-07-04 from this exact
    # XRD/Moke byte-diff) must read every Moke window-level graph as linear --
    # not just heuristically (all these ranges are well under 3 decades, so
    # this also passed before the flag; the real regression guard is XRD above).
    assert all(x["y_log"] is False for x in moke)

    # per-layer axis ranges, validated against ground_truth/Moke/index.json:
    # Graph4 (2 layers, both x=(0.9,3.1), y=(-50,3000)/(400,1500)), Graph7
    # (2 layers, both x=(-7000,7000), y=(-1.25,1.25)/(-1.2,1.2)), Graph10 (4
    # layers = Graph7's 2 then Graph4's 2, in that order).
    g4 = [x for x in moke if x["name"] == "Graph4"]
    assert [x["layer"] for x in g4] == [1, 2]
    assert [(x["x_from"], x["x_to"], x["y_from"], x["y_to"]) for x in g4] == [
        (0.9, 3.1, -50.0, 3000.0),
        (0.9, 3.1, 400.0, 1500.0),
    ]
    g7 = [x for x in moke if x["name"] == "Graph7"]
    assert [x["layer"] for x in g7] == [1, 2]
    assert [(x["x_from"], x["x_to"], x["y_from"], x["y_to"]) for x in g7] == [
        (-7000.0, 7000.0, -1.25, 1.25),
        (-7000.0, 7000.0, -1.2, 1.2),
    ]
    g10 = [x for x in moke if x["name"] == "Graph10"]
    assert [x["layer"] for x in g10] == [1, 2, 3, 4]
    assert [(x["x_from"], x["x_to"], x["y_from"], x["y_to"]) for x in g10] == [
        (-7000.0, 7000.0, -1.25, 1.25),
        (-7000.0, 7000.0, -1.2, 1.2),
        (0.9, 3.1, -50.0, 3000.0),
        (0.9, 3.1, 400.0, 1500.0),
    ]


@pytest.mark.realdata
@_needs("XRD.opj")
def test_realdata_xrd_axis_titles_and_legend_labels() -> None:
    """Axis-title/legend-label routing, pinned against the live-Origin COM
    extras oracle (``ground_truth/XRD/graph_extras.json``, 2026-07-06):
    every graph carries a literal escaped X title (``2\\g(q)`` -> "2θ";
    Pt311Phi ``\\g(j)`` -> "φ"), exactly two carry a literal Y title, the
    other seven use Origin's auto template ``%(?Y)`` which must not ship
    (the frontend falls back to the column long-name, mirroring Origin's own
    auto-resolution), and the four legend-bearing graphs keep their
    ``\\l(n) %(n)`` entries verbatim."""
    from quantized.io.origin_project.figures import extract_figures
    from quantized.routes.parsers import _import_with_books

    xrd = extract_figures((_CORPUS / "XRD.opj").read_bytes())
    by_name = {f["name"]: f for f in xrd}
    assert by_name["Si-YIG-Co"]["x_title"] == "2θ"
    assert by_name["Pt311Phi"]["x_title"] == "φ"
    assert all(f["x_title"] != "" for f in xrd)
    assert by_name["Si-YIG-Co"]["y_title"] == "Intensity (arb. units)"
    assert by_name["Graph3"]["y_title"] == "Intensity (arb. units)"
    # An auto title leaves the extractor as its code (F-1528); the import names it from the first
    # plot's column or leaves it empty, and never ships the code
    assert by_name["Graph1"]["y_title"] == "%(?Y)"
    shipped = _import_with_books(_CORPUS / "XRD.opj")[0]["figures"]
    assert not [f["name"] for f in shipped if "%(" in f["x_title"] + f["y_title"]]
    assert by_name["Graph1"]["legend_labels"] == ["%(1)", "%(2)"]
    # oracle: Si-YIG-Py's legend has a dangling third swatch with no caption
    assert by_name["Si-YIG-Py"]["legend_labels"] == ["%(1)", "%(2)", ""]
    assert by_name["Si-YIG-Co"]["legend_labels"] == []
    # the axis-title text does not leak into the flat annotations bucket
    assert "Intensity" not in " ".join(by_name["Si-YIG-Co"]["annotations"])


@pytest.mark.realdata
@pytest.mark.skipif(
    not has_project(_CORPUS / "PNR.opj"),
    reason="127 MB PNR.opj not in local corpus (or an un-fetched LFS pointer)",
)
def test_realdata_pnr_merge_windows_recovered() -> None:
    """Decode-plan item 40: PNR.opj's 6 "Merge Graph Windows" results
    (`Graph30`-`Graph33`/`PNRDWMerge`/`PNRmerge_Jan16`) were previously
    entirely absent from `extract_figures` -- their layer-continuation
    blocks carry head byte 0x5f, which the graph-vs-worksheet gate didn't
    recognize as a layer at all, so the whole window was skipped as "not a
    figure" (see `figures.py`'s `_LAYER_HEAD_BYTES`). Each now yields
    several per-layer plot-state dicts with sane reflectivity axis ranges
    (Q in nm⁻¹, log R) and real curve bindings."""
    from quantized.io.origin_project.figures import extract_figures

    figs = extract_figures((_CORPUS / "PNR.opj").read_bytes())
    names = {f["name"] for f in figs}
    merge_names = {"Graph30", "Graph31", "Graph32", "Graph33", "PNRDWMerge", "PNRmerge_Jan16"}
    assert merge_names <= names

    dw = [f for f in figs if f["name"] == "PNRDWMerge"]
    assert len(dw) == 8  # 8 merged reflectivity panels
    assert [x["layer"] for x in dw] == list(range(1, 9))
    assert all(x["x_from"] == 0.0 for x in dw)
    assert all(0.14 < x["x_to"] < 0.16 for x in dw)
    assert all(x["y_from"] == pytest.approx(1e-7) for x in dw)
    assert all(x["y_log"] is True for x in dw)  # log-R reflectivity
    # curve anchors bind to REAL, currently-imported books, not garbage
    dw_books = {c["book"] for x in dw for c in x["curves"]}
    assert dw_books  # at least one curve resolved per merged window
    assert dw_books <= {
        "DW150G", "DW15G", "DW15Gfrom700m", "DW300G", "DW40G", "DW450G", "DW650G", "DW7kOe",
    }

    g31 = [f for f in figs if f["name"] == "Graph31"]
    assert len(g31) == 3
    g31_books = {c["book"] for x in g31 for c in x["curves"]}
    assert g31_books <= {"Book35", "Book36", "Book37"}


@pytest.mark.realdata
@_needs("PNR.opj")
def test_realdata_pnr_graph1_region_shades_and_composite_legend() -> None:
    """Decode-plan item 41 anchor: PNR.opj Graph1 (the SLD-profile double-Y
    window) carries 6 `Rect*` film-stack bands on layer 1 — extents
    partitioning the x range, fills matching the live-Origin PNG oracle
    exactly (Ru=red, Air/SiO2=light gray, Py=olive, YIG=blue, Pt=orange) —
    and ONE composite lowercase-`legend` object whose dotted entries caption
    both layers (`%(1.1)` -> layer 1, `%(2.1)`-`%(2.4)` -> layer 2)."""
    from quantized.io.origin_project.figures import extract_figures

    figs = extract_figures((_CORPUS / "PNR.opj").read_bytes())
    g1 = [f for f in figs if f["name"] == "Graph1"]
    assert [f["layer"] for f in g1] == [1, 2]
    l1, l2 = g1

    shades = l1["region_shades"]
    assert len(shades) == 6
    # fills in block-stream order: Rect5(Ru) Rect4(Air) Rect3(Py) Rect2(YIG)
    # Rect1(Pt) Rect(SiO2) — 6/6 against the COM-exported PNG oracle.
    assert [s["fill"] for s in shades] == [
        "#FF0000", "#C0C0C0", "#008000", "#0000FF", "#FF8000", "#C0C0C0",
    ]
    # bands span (nearly) the full y range and tile the x range [2950, 3700]
    for s in shades:
        assert s["y1"] < -0.9 and s["y2"] > 9.9
        assert 2949 < s["x1"] < s["x2"] < 3701
    xs = sorted((s["x1"], s["x2"]) for s in shades)
    assert xs[0][0] == pytest.approx(2950, abs=1)
    assert xs[-1][1] == pytest.approx(3700, abs=1)
    for (_, prev_hi), (nxt_lo, _) in zip(xs, xs[1:], strict=False):
        assert nxt_lo == pytest.approx(prev_hi, abs=2)  # adjacent, no holes

    # the composite legend distributed across both layers, re-indexed
    assert l1["legend_labels"] == ["%(1)"]
    assert l2["legend_labels"] == ["%(1)", "%(2)", "%(3)", "%(4)"]
    # layer 2 has no bands of its own (all six Rects sit in layer 1's span)
    assert l2["region_shades"] == []


def test_figures_absent_on_plain_synthetic(tmp_path) -> None:
    from quantized.io.origin_project.figures import extract_figures

    assert extract_figures(_synthetic_opj()) == []


# ── synthetic .opj figure records (plan item 19 gap fill) ────────────────────
#
# `figures.py` previously had no positive-path synthetic test at all -- only
# the realdata anchors above and the negative "absent" check just above. These
# build the CPYA graph-window + layer-continuation record shape in-test.


def _fig_window_header(name: str) -> bytes:
    """A graph-window header block: 00 00 <Name> 00 …, >=150 B (figures.py's
    `_is_window_header`, shared with windows.py)."""
    payload = b"\x00\x00" + name.encode("latin1") + b"\x00"
    payload += b"\x00" * (160 - len(payload))
    return _block(payload)


def _fig_layer_block(
    x_from: float,
    x_to: float,
    y_from: float,
    y_to: float,
    *,
    hint: str = "",
    y_scale_flag: bytes | None = None,
    head: int = 0x1F,
) -> bytes:
    """The layer-continuation block read immediately after a graph header:
    head `00 00 <head> 00` (0x1f for a window's first layer or a subsequent
    OVERLAID layer, e.g. double-Y; the rarer 0x17 for a subsequent STACKED/
    TILED-PANEL layer -- see `figures.py`'s `_LAYER_HEAD_BYTES`), axis
    (from, to) doubles at 15/23 (X) and 58/66 (Y), an optional `source_hint`
    cstring at offset 208, and an optional 2-byte Y-scale flag at offset 98
    (`01 00` linear / `08 01` log10 -- see `figures.py`'s `_y_scale_flag`;
    left zero/unrecognized by default so existing heuristic-only tests are
    unaffected)."""
    payload = bytearray(240)
    payload[0:4] = bytes([0, 0, head, 0])
    struct.pack_into("<d", payload, 15, x_from)
    struct.pack_into("<d", payload, 23, x_to)
    struct.pack_into("<d", payload, 58, y_from)
    struct.pack_into("<d", payload, 66, y_to)
    if hint:
        hb = hint.encode("latin1")
        payload[208 : 208 + len(hb)] = hb
    if y_scale_flag is not None:
        payload[98:100] = y_scale_flag
    return _block(bytes(payload))


def _fig_curve_block() -> bytes:
    """A 133-byte curve/legend object block: figures.py counts one per curve
    whenever `size == 133` and `payload[2] == 0x07`."""
    payload = bytearray(133)
    payload[2] = 0x07
    return _block(bytes(payload))


def _fig_text_block(text: str) -> bytes:
    return _block(text.encode("latin1"))


def _fig_named_header(name: str, *, type_byte: int = 0x00) -> bytes:
    """A 133-byte graph-child object header carrying its own name at the
    fixed payload offset `figures.py`'s `_OBJ_NAME_OFFSET` (70) reads --
    mirrors the real `YL`/`XB`/`YR`/`Legend`/`TextN`/`LineN` headers (see
    `figures.py`'s module docstring, "Axis-title / legend-label routing")."""
    payload = bytearray(133)
    payload[2] = type_byte
    nb = name.encode("latin1")
    payload[70 : 70 + len(nb)] = nb
    payload[70 + len(nb)] = 0  # NUL terminator (`_cstring` requires one)
    return _block(bytes(payload))


def _fig_format_block() -> bytes:
    """The fixed-size, textless "format" block that always separates a named
    object's header from its own content block in the real corpus (see
    `figures.py`'s module docstring); its exact size varies by object type in
    real data, but nothing reads it, so any small filler works here."""
    return _block(bytes(103))


def test_synthetic_opj_figure_decodes_ranges_curves_and_annotations() -> None:
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        + _fig_curve_block()
        + _fig_curve_block()
        + _fig_text_block("Field Sweep (Oe)")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    f = figs[0]
    assert f["name"] == "Graph1"
    assert f["layer"] == 1  # a single-layer window always gets layer=1
    assert (f["x_from"], f["x_to"]) == (0.0, 10.0)
    assert (f["y_from"], f["y_to"]) == (0.0, 100.0)
    assert f["x_log"] is False and f["y_log"] is False
    assert f["n_curves"] == 2  # counted from the two 133-byte curve blocks
    assert f["source_hint"] == "Book1"
    assert "Field Sweep (Oe)" in f["annotations"]


def test_synthetic_opj_two_layer_window_yields_one_figure_per_layer() -> None:
    """Item 36 (multi-layer windows): a window with TWO layer-continuation
    blocks (a double-Y-style overlay, mirroring Moke's real Graph7) yields
    TWO figure dicts -- not one dict merging both layers -- each with its
    own 1-based `layer`, its own axis range/hint, and its own curve count
    scoped to the blocks between its own layer-continuation record and the
    next (or the window's end)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        + _fig_curve_block()
        + _fig_layer_block(0.0, 10.0, -50.0, 50.0, hint="Book2")
        + _fig_curve_block()
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert [f["name"] for f in figs] == ["Graph1", "Graph1"]
    assert [f["layer"] for f in figs] == [1, 2]
    assert (figs[0]["x_from"], figs[0]["x_to"], figs[0]["y_from"], figs[0]["y_to"]) == (
        0.0,
        10.0,
        0.0,
        100.0,
    )
    assert (figs[1]["x_from"], figs[1]["x_to"], figs[1]["y_from"], figs[1]["y_to"]) == (
        0.0,
        10.0,
        -50.0,
        50.0,
    )
    assert figs[0]["source_hint"] == "Book1" and figs[1]["source_hint"] == "Book2"
    assert figs[0]["n_curves"] == 1  # only the curve block BEFORE layer 2's record
    assert figs[1]["n_curves"] == 2  # the two curve blocks AFTER it


def test_synthetic_opj_stacked_panel_layer_head_byte_recognized() -> None:
    """A subsequent layer whose continuation block's head byte is 0x17 (the
    rarer "stacked/tiled panel" marker, mirroring Moke's real Graph4 --
    see `figures.py`'s `_LAYER_HEAD_BYTES`) is recognized as a real layer
    boundary exactly like the ordinary 0x1f overlay marker."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph4")
        + _fig_layer_block(0.9, 3.1, -50.0, 3000.0, head=0x1F)
        + _fig_curve_block()
        + _fig_curve_block()
        + _fig_layer_block(0.9, 3.1, 400.0, 1500.0, head=0x17)
        + _fig_curve_block()
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert [f["layer"] for f in figs] == [1, 2]
    assert (figs[0]["y_from"], figs[0]["y_to"]) == (-50.0, 3000.0)
    assert (figs[1]["y_from"], figs[1]["y_to"]) == (400.0, 1500.0)
    assert figs[0]["n_curves"] == 2 and figs[1]["n_curves"] == 2


def test_synthetic_opj_merge_window_layer_head_byte_recognized() -> None:
    """Decode-plan item 40: a "Merge Graph Windows" result's layer-
    continuation blocks all carry head byte 0x5f (0x1f | 0x40), including
    the FIRST one right after the window header -- unlike 0x17, which only
    ever appears as a subsequent layer. Before this byte was recognized,
    `extract_figures` rejected the whole window at the graph-vs-worksheet
    gate (the first post-header block didn't look like a layer at all), so
    the window produced NO figures whatsoever -- the real-corpus gap behind
    PNR.opj's `Graph30`-`Graph33`/`PNRDWMerge`/`PNRmerge_Jan16` (see
    `figures.py`'s `_LAYER_HEAD_BYTES`)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("MergedGraph")
        + _fig_layer_block(0.0, 0.15, 1e-7, 2.0, hint="Pd", head=0x5F)
        + _fig_curve_block()
        + _fig_layer_block(0.0, 0.15, 1e-7, 2.0, hint="Pd", head=0x5F)
        + _fig_curve_block()
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert [f["name"] for f in figs] == ["MergedGraph", "MergedGraph"]
    assert [f["layer"] for f in figs] == [1, 2]
    assert figs[0]["n_curves"] == 1 and figs[1]["n_curves"] == 2
    assert (figs[0]["x_from"], figs[0]["x_to"]) == (0.0, 0.15)
    assert (figs[0]["y_from"], figs[0]["y_to"]) == (1e-7, 2.0)


def test_synthetic_opj_multiple_figures_and_log_heuristic() -> None:
    """Two graph windows in one project, and a trailing worksheet window that
    closes the second graph without starting a new figure."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(1.0, 8.0, 1.0, 5000.0)  # y spans >=3 decades -> log heuristic
        + _zero()
        + _fig_window_header("Graph2")
        + _fig_layer_block(-100.0, 100.0, -50.0, 50.0)
        + _zero()
        + _window_header("Sheet1")  # a worksheet window ends the second graph
    )
    figs = extract_figures(blob)
    assert [f["name"] for f in figs] == ["Graph1", "Graph2"]
    assert figs[0]["x_log"] is False and figs[0]["y_log"] is True
    assert figs[1]["x_log"] is False and figs[1]["y_log"] is False


def test_synthetic_opj_figure_curve_count_from_legend_text() -> None:
    """When no 133-byte curve-count blocks are present, the legend-text
    `\\l(n)` markers (per-curve legend captions) recover the curve count."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph3")
        + _fig_layer_block(0.0, 1.0, 0.0, 1.0)
        + _fig_text_block(r"\l(1) %(1)\l(2) %(2)")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["n_curves"] == 2


def test_synthetic_opj_figure_routes_axis_titles_and_legend_labels() -> None:
    """2026-07-05: named graph-child objects (`YL`/`XB`/`YR`/`Legend`/`TextN`)
    route their own content into `y_title`/`x_title`/`y2_title`/
    `legend_labels`/`annotations` instead of one flat bucket -- mirrors the
    real XRD.opj/hc2convert.opj byte layout (see `figures.py`'s module
    docstring). The legend's `\\l(2)` line is left at the untouched auto
    template (`%(2)`) while `\\l(1)` is hand-relabeled to `"Nb"`, exactly the
    hc2convert.opj shape; a genuine `Text1` annotation AFTER the curve
    blocks still lands in `annotations` (the curve-count blocks between
    Legend and Text1 don't disturb the routing -- see the module docstring)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        + _fig_named_header("YL")
        + _fig_format_block()
        + _fig_text_block("Intensity (arb. units)")
        + _fig_named_header("XB")
        + _fig_format_block()
        + _fig_text_block("2theta (degrees)")
        + _fig_named_header("Legend")
        + _fig_format_block()
        + _fig_text_block("\\l(1) Nb\r\n\\l(2) %(2)")
        + _fig_curve_block()
        + _fig_curve_block()
        + _fig_named_header("Text1")
        + _fig_format_block()
        + _fig_text_block("Peak label")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    f = figs[0]
    assert f["y_title"] == "Intensity (arb. units)"
    assert f["x_title"] == "2theta (degrees)"
    assert f["y2_title"] == ""  # no YR object in this synthetic layer
    assert f["legend_labels"] == ["Nb", "%(2)"]
    assert f["annotations"] == ["Peak label"]
    # none of the title/legend text leaks into the flat annotations bucket
    assert "Intensity (arb. units)" not in f["annotations"]
    assert "2theta (degrees)" not in f["annotations"]
    assert f["n_curves"] == 2


def test_synthetic_opj_header_block_bytes_never_scanned_as_text() -> None:
    """The 133-byte object header's own geometry floats can contain printable
    accidents; they must never be filed into the bucket the header just set.
    Regression for hc2convert.opj Graph13-18, whose YL headers all surfaced a
    bogus ``y_title == "TEP]"`` from 4 printable bytes inside their position
    doubles (the real YL content there is the untouched auto-template)."""
    from quantized.io.origin_project.figures import extract_figures

    payload = bytearray(133)
    payload[20:24] = b"TEP]"  # printable junk inside the header's float bytes
    payload[70:73] = b"YL\x00"  # the real object name at _OBJ_NAME_OFFSET
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph13")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0)
        + _block(bytes(payload))
        + _fig_format_block()
        + _fig_text_block("%(?Y)")  # untouched auto-template -> no title
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["y_title"] == ""  # junk never becomes a title
    assert "TEP]" not in figs[0]["annotations"]


def test_parse_legend_labels_multiple_entries_on_one_line() -> None:
    """Several ``\\l(n)`` entries can share one line with no newline between
    them (Hc2 data.opju Graph3: ``\\l(4) Nb\\l(5) Nb/Al\\l(6) Nb/Au``) -- each
    still parses as its own label instead of mangling into one caption."""
    from quantized.io.origin_project.figure_text import _parse_legend_labels

    got = _parse_legend_labels([r"\l(1) %(1)", r"\l(4) Nb\l(5) Nb/Al\l(6) Nb/Au"])
    assert got == ["%(1)", "", "", "Nb", "Nb/Al", "Nb/Au"]


def test_legend_parsers_disagree_by_design_on_mixed_dotted_and_plain_text() -> None:
    """MAIN #8e regression: both legend parsers ride ONE grammar walk
    (``figure_text._iter_legend_entries``) but are deliberately NOT each
    other's projections. On a text mixing dotted ``\\l(layer.plot)`` and
    plain ``\\l(n)`` entries, the plain parser keeps ignoring the dotted
    entries (its by-design contract), while the layered parser files the
    plain entry into layer 1 ALONGSIDE the re-indexed ``\\l(1.plot)``
    entries — so layer 1 of the layered result legitimately differs from
    the plain result on the same input. This is exactly why
    ``_parse_legend_labels`` must never delegate to
    ``_parse_legend_layers(...)[1]``."""
    from quantized.io.origin_project.figure_text import (
        _parse_legend_labels,
        _parse_legend_layers,
    )

    mixed = [r"\l(1.1) %(1.1)\l(2) Plain\l(2.1) Other"]
    assert _parse_legend_labels(mixed) == ["", "Plain"]
    assert _parse_legend_layers(mixed) == {1: ["%(1)", "Plain"], 2: ["Other"]}


def _fig_shape_object(
    left: float,
    top: float,
    width: float,
    height: float,
    *,
    color: int = 0x12,
    name: str = "Rect",
) -> bytes:
    """A region-shape graphic object (decode-plan item 41): the 133-byte
    header with type tag 0x31 + its name, then the 130-byte geometry+fill
    body (layer-frame fraction doubles at 10/18/26/34, the fill ocolor u32
    at 66 and its low-byte mirror at 7), then the 1-byte terminator — the
    exact three-block shape every one of the 329 corpus instances has (see
    ``opj_shapes.py``'s module docstring)."""
    header = bytearray(133)
    header[2] = 0x31
    nb = name.encode("latin1")
    header[70 : 70 + len(nb)] = nb
    body = bytearray(130)
    body[7] = color & 0xFF
    struct.pack_into("<d", body, 10, left)
    struct.pack_into("<d", body, 18, top)
    struct.pack_into("<d", body, 26, width)
    struct.pack_into("<d", body, 34, height)
    struct.pack_into("<I", body, 66, color)
    return _block(bytes(header)) + _block(bytes(body)) + _block(b"\x00")


def test_synthetic_opj_region_shape_decodes_extent_and_fill() -> None:
    """Item 41 (the general shape): a `Rect*` object (header type 0x31 + the
    130-byte body) decodes into `region_shades` — extents converted from
    layer-frame fractions to DATA coordinates via the confirmed
    `frac_to_data` model (top fraction measured from the axis TOP), fill via
    the on-disk ocolor (0-based classic palette / direct COLORREF)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        # left=0.1, top=0.0, width=0.2, height=1.0 on x=[0,10], y=[0,100]:
        # x1=1, x2=3, full y span. Palette 0x0e (0-based) = orange #FF8000.
        + _fig_shape_object(0.1, 0.0, 0.2, 1.0, color=0x0E)
        # A direct-COLORREF fill (0x01BBGGRR): 0x012DAFE6 -> #E6AF2D.
        + _fig_shape_object(0.5, 0.25, 0.1, 0.5, color=0x012DAFE6)
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    shades = figs[0]["region_shades"]
    assert len(shades) == 2
    s0, s1 = shades
    assert (s0["x1"], s0["x2"]) == (pytest.approx(1.0), pytest.approx(3.0))
    assert (s0["y1"], s0["y2"]) == (pytest.approx(0.0), pytest.approx(100.0))
    assert s0["fill"] == "#FF8000"
    assert (s1["x1"], s1["x2"]) == (pytest.approx(5.0), pytest.approx(6.0))
    # top 0.25..0.75 measured from the axis TOP
    assert (s1["y1"], s1["y2"]) == (pytest.approx(25.0), pytest.approx(75.0))
    assert s1["fill"] == "#E6AF2D"
    # the shape's binary body never leaks into the text buckets
    assert figs[0]["annotations"] == []
    assert figs[0]["n_curves"] == 1


def test_synthetic_opj_region_shape_bad_body_dropped_never_guessed() -> None:
    """A shape body whose geometry doubles are implausible yields NO shade at
    all — dropped, never guessed; an unrecognized fill ocolor type ships the
    extent with `fill: None` rather than a guessed colour."""
    from quantized.io.origin_project.figures import extract_figures

    bad_header = bytearray(133)
    bad_header[2] = 0x31
    bad_header[70:75] = b"Rect\x00"
    junk_body = bytearray(130)
    struct.pack_into("<d", junk_body, 10, 1e300)  # implausible fraction
    unknown_color = 0x7F000001  # neither palette (0x00) nor COLORREF (0x01)
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph2")
        + _fig_layer_block(0.0, 1.0, 0.0, 1.0)
        + _block(bytes(bad_header))
        + _block(bytes(junk_body))
        + _block(b"\x00")
        + _fig_shape_object(0.2, 0.0, 0.2, 1.0, color=unknown_color)
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    shades = figs[0]["region_shades"]
    assert len(shades) == 1  # the junk body produced nothing
    assert shades[0]["fill"] is None  # extent kept, colour never guessed


def test_synthetic_opj_composite_legend_distributes_across_layers() -> None:
    """Item 41 (the composite-legend class): ONE legend object — named
    lowercase `legend`, as every corpus composite window spells it — carries
    dotted ``\\l(layer.plot)`` entries for BOTH layers of a double-Y window
    (the PNR.opj Graph1 shape). Each layer's dict gets its own slice, with
    the auto template re-indexed to that layer's own curve ordinals
    (``%(2.1)`` -> ``%(1)``); hand-edited literal entries pass through."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        + _fig_named_header("legend")
        + _fig_format_block()
        + _fig_text_block("\\l(1.1) %(1.1)   \\l(2.1) %(2.1)   \\l(2.2) Hand label")
        + _fig_curve_block()
        + _fig_layer_block(0.0, 10.0, -1.0, 1.0, hint="Book1")
        + _fig_curve_block()
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert [f["layer"] for f in figs] == [1, 2]
    assert figs[0]["legend_labels"] == ["%(1)"]
    assert figs[1]["legend_labels"] == ["%(1)", "Hand label"]
    # the private distribution key never ships
    assert all("_legend_raw" not in f for f in figs)


def test_synthetic_opj_lowercase_legend_plain_entries_still_parse() -> None:
    """The legend-name match is case-insensitive (the composite windows name
    the object `legend`); a lowercase legend holding PLAIN ``\\l(n)`` entries
    parses exactly like the capitalized one — per-layer, no distribution."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph3")
        + _fig_layer_block(0.0, 1.0, 0.0, 1.0)
        + _fig_named_header("legend")
        + _fig_format_block()
        + _fig_text_block("\\l(1) Nb\r\n\\l(2) %(2)")
        + _fig_curve_block()
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["legend_labels"] == ["Nb", "%(2)"]


def test_synthetic_opj_plain_legend_never_overwritten_by_distribution() -> None:
    """A layer whose own plain legend already parsed keeps it even when the
    window also carries dotted entries somewhere (never clobbered)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph4")
        + _fig_layer_block(0.0, 1.0, 0.0, 1.0)
        + _fig_named_header("Legend")
        + _fig_format_block()
        + _fig_text_block("\\l(1) Mine")
        + _fig_layer_block(0.0, 1.0, -1.0, 1.0)
        + _fig_named_header("legend")
        + _fig_format_block()
        + _fig_text_block("\\l(1.1) Stolen\\l(2.1) Theirs")
    )
    figs = extract_figures(blob)
    assert figs[0]["legend_labels"] == ["Mine"]  # plain parse wins
    assert figs[1]["legend_labels"] == ["Theirs"]


def test_synthetic_opj_figure_unnamed_header_falls_back_to_annotations() -> None:
    """Fallback (module docstring): a layer with NO resolvable named header
    at all keeps feeding its recovered text into `annotations`, exactly the
    pre-2026-07-05 behavior -- `x_title`/`y_title`/`y2_title`/`legend_labels`
    stay empty rather than losing the text."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0, hint="Book1")
        + _fig_curve_block()
        + _fig_curve_block()
        + _fig_text_block("Field Sweep (Oe)")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    f = figs[0]
    assert f["annotations"] == ["Field Sweep (Oe)"]
    assert f["x_title"] == "" and f["y_title"] == "" and f["y2_title"] == ""
    assert f["legend_labels"] == []


# ── synthetic .opj Y-scale flag (isolated 2026-07-04 against the XRD/Moke
# byte-diff -- see figures.py's `_y_scale_flag` module docstring) ────────────


def test_synthetic_y_scale_flag_log_overrides_heuristic() -> None:
    """The `08 01` flag reads Y as log even though the range itself spans
    under a decade (0.5 -> 2.0) -- the shape the old decade heuristic alone
    would call linear, exactly like several real PNR/SuperlatticeFits
    reflectivity sub-ranges."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(18.0, 100.0, 0.5, 2.0, y_scale_flag=b"\x08\x01")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["y_log"] is True


def test_synthetic_y_scale_flag_linear_overrides_heuristic() -> None:
    """The `01 00` flag reads Y as linear even though the range spans 6
    decades (the shape the old decade heuristic alone would call log)."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(1.0, 8.0, 0.5, 500000.0, y_scale_flag=b"\x01\x00")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["y_log"] is False


def test_synthetic_y_scale_flag_unrecognized_falls_back_to_heuristic() -> None:
    """A block too short for the flag offset, or an unrecognized 2-byte
    value there, falls back to the decade heuristic unchanged."""
    from quantized.io.origin_project.figures import extract_figures

    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(1.0, 8.0, 1.0, 5000.0)  # default payload: zero bytes at 98/99
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    assert figs[0]["y_log"] is True  # 5000/1 >= 1e3 -> decade heuristic, unchanged


def test_extra_sheet_datasets_become_pseudo_books(tmp_path) -> None:
    data = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 32) + _zero()
        + _header("Bk_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Bk_A@2") + _data([9.0, 8.0, 7.0])
    )
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_write(tmp_path, "sheets.opj", data))
    names = {b.metadata["origin_book"] for b in books}
    assert names == {"Bk", "Bk@2"}
    s2 = next(b for b in books if b.metadata["origin_book"] == "Bk@2")
    assert list(s2.time) == [9.0, 8.0, 7.0]


@pytest.mark.realdata
@_needs("Moke.opj")
def test_realdata_moke_fit_sheets_recovered() -> None:
    from quantized.io.origin_project import read_origin_books

    books = {b.metadata["origin_book"]: b for b in read_origin_books(_CORPUS / "Moke.opj")}
    assert "Book4@2" in books and "Book4@3" in books  # FitLinear sheets
    assert books["Book4@3"].values.shape[0] == 1000  # fit-curve table
    # Origin's own tab name, not "sheet 2" (F-1523)
    assert books["Book4@2"].metadata["origin_book_long"].endswith("(FitLinear1)")


@pytest.mark.realdata
@_needs("hc2convert.opj")
def test_realdata_hc2convert_text_columns_recovered() -> None:
    """Plan item 4: non-double "Text & Numeric" columns decode as metadata,
    never garbage. hc2convert.opj holds 58 Hc2-extraction result columns where
    the critical-field fit failed for every row, and Origin stores the
    literal text "NaN" -- previously silently dropped, now recovered."""
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_CORPUS / "hc2convert.opj")
    total_text_cols = sum(len(b.metadata.get("origin_text_columns", {})) for b in books)
    # 58 literal-"NaN" fit-failure columns + one parameter-text column "A" in
    # each of the 34 A6221Lockin* books (header-driven decode, #643).
    with_a = [b for b in books if "A" in b.metadata.get("origin_text_columns", {})]
    assert len(with_a) == 34
    assert total_text_cols == 58 + 34

    da = next(b for b in books if b.metadata["origin_book"] == "A6221LockinDA")
    assert set(da.metadata["origin_text_columns"]) == {"A", "U", "V"}
    assert da.metadata["origin_text_columns"]["U"] == ["NaN"] * 1930
    assert "U" not in da.labels and "V" not in da.labels  # never in the numeric contract

    # Column A against Origin's own export of the same books (the .opju twin's
    # COM oracle): no cell carries storage framing bytes, and every decoded
    # cell is a string Origin shows. A string longer than the record's inline
    # slot is stored as a truncated prefix behind a marker; such a cell is
    # blank (and diagnosed), never the prefix posing as the value.
    oracle = _CORPUS / "specimens" / "ground_truth" / "Hc2 data"
    checked = 0
    for b in with_a:
        name = b.metadata["origin_book"]
        f = oracle / f"{name}_s1.csv"
        if not name.startswith("A6221Lockin") or not f.exists():
            continue
        with f.open(encoding="utf-8-sig", newline="") as fh:
            shown = {row[0] for row in list(csv.reader(fh))[2:] if row}
        cells = b.metadata["origin_text_columns"]["A"]
        assert not any(chr(ch) in c for c in cells for ch in (1, 2, 0x7F))  # framing bytes
        # (the oracle hides the first stored row of 7 books: a view artifact)
        assert all(c == "" or c in shown for c in cells[1:])
        diag = b.metadata.get("origin_data_diagnostics")
        assert diag is None or all(d["category"] == "cells" for d in diag["details"])
        checked += 1
    if oracle.exists():
        assert checked == 34


@pytest.mark.realdata
@_needs("hc2convert.opj")
def test_realdata_hc2convert_report_sheets_recovered() -> None:
    """Plan item 4 (report-sheet residue): the 407 FitLinear/NLFit report
    columns that `decode_inline_text` honestly dropped (they overflow its
    8-byte value area with variable-length `cell://...` reference strings)
    now decode via the wider, column-specific `decode_report_strings` record
    shape -- recovered as metadata, never `.values`/`.labels`, and every
    previously-still-dropped column is accounted for (no leftover gap, no
    collision with the 58 inline-text/numeric columns)."""
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_CORPUS / "hc2convert.opj")
    total_report_cols = sum(len(b.metadata.get("origin_report_sheets", {})) for b in books)
    # The 407 of the pre-header-driven decode were 404 fit-sheet columns plus
    # 3 (of 34) columns of the report-only Table shells. The 404 are unchanged;
    # the header-driven decode completes the shells: all 17 Tables carry
    # exactly A and B. (No oracle exports these -- Origin evaluates their
    # cell:// references -- so the pin is structural, and the shells are
    # flagged unresolved below.)
    shells = [b for b in books if re.fullmatch(r"Table\d+", b.metadata["origin_book"])]
    assert len(shells) == 17
    assert all(sorted(b.metadata["origin_report_sheets"]) == ["A", "B"] for b in shells)
    assert all(b.metadata["origin_values_unresolved"] is True for b in shells)
    assert all(b.values.shape == (0, 0) for b in shells)
    assert total_report_cols - 2 * len(shells) == 404

    book2_2 = next(b for b in books if b.metadata["origin_book"] == "Book2@2")
    reports = book2_2.metadata["origin_report_sheets"]
    assert reports["C"][:2] == ["cell://Notes.Description", "cell://Notes.UserName"]
    assert all(c not in book2_2.labels for c in reports)  # never in the numeric contract

    # A sheet made entirely of report columns (no plausible-numeric column at
    # all) still surfaces as its own pseudo-book instead of being dropped.
    table3 = next(b for b in books if b.metadata["origin_book"] == "Table3")
    assert table3.values.shape == (0, 0)
    assert "cell://" in table3.metadata["origin_report_sheets"]["A"][0]


# ── synthetic .opju FPC codec round-trip (runs in CI) ─────────────────────────
#
# A test-local FPC *encoder* mirroring the decoder's model (canonical
# Burtscher FPC: FCM value-hash + DFCM stride-hash, 2^12 tables, canonical
# bcode widths where codes 0-3 store 0-3 bytes and 4-7 store 5-8). Encoding
# synthetic columns and decoding them pins the width table — the low codes
# were misread as (c&7)+1 until 2026-07-04 and only ultra-smooth data
# exercises them (the "DFCM-collision" drop-outs, plan item 32).


def _varint(v: int) -> bytes:
    out = bytearray()
    while True:
        b7 = v & 0x7F
        v >>= 7
        out.append(b7 | (0x80 if v else 0))
        if not v:
            return bytes(out)


def _zz(n: int) -> bytes:
    """ZigZag-encode a signed int as a varint."""
    return _varint((n << 1) ^ (n >> 63) if n >= 0 else ((-n) << 1) - 1)


def _fpc_encode(values: list[float]) -> bytes:
    """Encode float64s with the canonical-FPC model the decoder implements."""
    mask = (1 << 64) - 1
    fcm: dict[int, int] = {}
    dfcm: dict[int, int] = {}
    fh = dh = last = 0
    nibbles: list[int] = []
    payloads: list[bytes] = []
    for x in values:
        val = struct.unpack("<Q", struct.pack("<d", x))[0]
        xor_f = val ^ fcm.get(fh, 0)
        xor_d = val ^ ((last + dfcm.get(dh, 0)) & mask)
        use_d = xor_d < xor_f
        resid = xor_d if use_d else xor_f
        nbytes = (resid.bit_length() + 7) // 8
        if nbytes == 4:
            nbytes = 5  # canonical FPC skips the 4-byte case
        code = nbytes if nbytes < 4 else nbytes - 1
        nibbles.append(code | (0x8 if use_d else 0))
        payloads.append(resid.to_bytes(8, "little")[:nbytes])
        stride = (val - last) & mask
        fcm[fh] = val
        dfcm[dh] = stride
        fh = ((fh << 6) ^ (val >> 48)) & 0xFFF
        dh = ((dh << 2) ^ (stride >> 40)) & 0xFFF
        last = val
    if len(nibbles) % 2:
        nibbles.append(0)
    out = bytearray()
    pi = 0
    for i in range(0, len(nibbles), 2):
        out.append(nibbles[i] | (nibbles[i + 1] << 4))
        for k in (i, i + 1):
            if k < len(values):
                out += payloads[k]
                pi += 1
    return bytes(out)


def _opju_record(name: str, segments: list[tuple], stream: bytes) -> bytes:
    """A named .opju column record: name + `0a 05 … ff ff` framing + segments."""
    nrows = sum(c for _, c, *_ in segments)
    fields = bytearray()
    for seg in segments:
        kind, count = seg[0], seg[1]
        if kind == "fpc":
            fields += _zz(-count)
        else:
            fields += _zz(count)
            value = seg[2]
            if value == 0.0:
                fields.append(0x64)
            else:
                fields += b"\x50" + struct.pack("<d", value)
    body = b"\xff\xff" + _varint(nrows) + b"\x00" + bytes(fields)
    if stream:
        body += b"\x0c" + stream
    nm = name.encode("latin1")
    return bytes([len(nm)]) + nm + b"\x0a\x05" + _varint(nrows) + body


def test_opju_codec_low_width_codes_round_trip() -> None:
    """Ultra-smooth data exercises 0-3-byte residual codes (the 2026-07-04 fix)."""
    from quantized.io.origin_project.opju_codec import scan_columns

    # near-constant stride ramp → tiny residuals → low bcodes
    values = [846.551 + 0.517 * i + 1e-9 * (i % 3) for i in range(40)]
    blob = b"CPYUA 4.3380 188\n" + _opju_record("TBook_A", [("fpc", 40)], _fpc_encode(values))
    cols = scan_columns(blob)
    assert len(cols) == 1 and cols[0][0] == "TBook_A"
    assert np.array_equal(cols[0][1], np.asarray(values))


def test_opju_segment_grammar_prefix_run_and_constant() -> None:
    """Repeat-run segments: plateau prefix (0x50 f64), zero run (0x64), and a
    stream-less constant column decode alongside a plain column."""
    from quantized.io.origin_project.opju_codec import scan_columns

    tail = [1.00355 - 0.001 * i for i in range(20)]
    plateau = _opju_record(
        "TBook_B", [("rep", 11, 1.00355), ("fpc", 20)], _fpc_encode(tail)
    )
    zeros = _opju_record("TBook_C", [("rep", 5, 0.0), ("fpc", 20)], _fpc_encode(tail))
    const = _opju_record("TBook_D", [("rep", 8, 2.5)], b"")
    blob = b"CPYUA 4.3380 188\n" + plateau + zeros + const
    cols = dict(scan_columns(blob))
    assert set(cols) == {"TBook_B", "TBook_C", "TBook_D"}
    assert np.array_equal(cols["TBook_B"], np.asarray([1.00355] * 11 + tail))
    assert np.array_equal(cols["TBook_C"], np.asarray([0.0] * 5 + tail))
    assert np.array_equal(cols["TBook_D"], np.full(8, 2.5))


def test_opju_chunked_staircase_record() -> None:
    """Interleaved repeat-runs + FPC bursts (logger staircase data), with a
    fresh predictor state per stream and the 1-byte 0x11 value tag."""
    from quantized.io.origin_project.opju_codec import scan_columns

    burst1 = [2.0, 3.0, 2.5]
    burst2 = [4.0, 4.5]
    # inline-stream layout: [-3][0c s1][+6][11 40][-2][0c s2][+4][64]
    nm = b"\x07TBook_E"
    body = (
        b"\xff\xff" + _varint(15) + b"\x00"
        + _zz(-3) + b"\x0c" + _fpc_encode(burst1)
        + _zz(6) + b"\x11\x40"  # 6 rows of 2.0 via the 1-byte top-byte tag
        + _zz(-2) + b"\x0c" + _fpc_encode(burst2)  # fresh state per stream
        + _zz(4) + b"\x64"  # 4 rows of 0.0
    )
    blob = b"CPYUA 4.3380 188\n" + nm + b"\x0a\x05" + _varint(15) + body
    cols = dict(scan_columns(blob))
    assert "TBook_E" in cols
    expect = burst1 + [2.0] * 6 + burst2 + [0.0] * 4
    assert np.array_equal(cols["TBook_E"], np.asarray(expect))


# ── synthetic .opju report-sheet columns (plan item 4, report-sheet residue) ──
#
# `.opju`'s (CPYUA) sibling of `.opj`'s decode_report_strings: a report column
# shares opju_codec's `0a 05 <varint> ff ff <varint>` record header, but the
# byte right after that second varint is 0x01 (not opju_codec's numeric 0x00)
# and what follows is a single ZigZag-varint segment count -m, then m
# consecutive <len:u8><ASCII bytes> strings (len=0 = a blank report cell) --
# pinned against specimens/fitreport2.opju (see opju_reports.py docstring).


def _opju_report_record(name: str, strings: list[str]) -> bytes:
    """A named .opju REPORT column record: name + `0a 05 <varint> ff ff
    <varint> 01 <ZigZag(-m)> <m x <len:u8><str>>` -- the shape
    `opju_reports.scan_report_columns` decodes."""
    m = len(strings)
    payload = bytearray()
    for s in strings:
        raw = s.encode("latin1")
        payload += bytes([len(raw)]) + raw
    body = b"\xff\xff" + _varint(11) + b"\x01" + _zz(-m) + bytes(payload)
    nm = name.encode("latin1")
    return bytes([len(nm)]) + nm + b"\x0a\x05" + _varint(11) + body


def test_opju_decodes_report_sheet_columns() -> None:
    """A report column's `0x01` tag (vs. a numeric column's `0x00`) routes to
    the string-segment grammar instead of opju_codec's FPC/repeat grammar;
    an empty string (len=0) is a valid blank report cell, not a failure."""
    from quantized.io.origin_project.opju_reports import scan_report_columns

    strings = ["cell://Parameters.B.Value", "", "cell://Parameters.xintercept.Value"]
    blob = b"CPYUA 4.3811 222\n" + _opju_report_record("FitBook_H@2", strings)
    cols = scan_report_columns(blob)
    assert cols == [("FitBook_H@2", strings)]


def test_opju_report_record_never_intercepts_a_numeric_column() -> None:
    """The two codecs are mutually exclusive by construction (gated on the
    same tag byte) -- a report scan over a plain numeric record finds
    nothing, and a numeric scan over a report record finds nothing."""
    from quantized.io.origin_project.opju_codec import scan_columns
    from quantized.io.origin_project.opju_reports import scan_report_columns

    numeric_blob = b"CPYUA 4.3811 222\n" + _opju_record(
        "TBook_A", [("fpc", 3)], _fpc_encode([1.0, 2.0, 3.0])
    )
    assert scan_report_columns(numeric_blob) == []

    report_blob = b"CPYUA 4.3811 222\n" + _opju_report_record("TBook_B", ["cell://Notes.Model"])
    assert scan_columns(report_blob) == []


def test_opju_report_positive_segment_stays_an_honest_drop() -> None:
    """A positive ZigZag segment count was observed on 2 of fitreport2.opju's
    28 report columns (its first two, with no cell:// content at all) and
    its shape is not understood -- honestly dropped, never guessed at."""
    from quantized.io.origin_project.opju_reports import scan_report_columns

    nm = b"\x0bFitBook_A@2"
    body = b"\xff\xff" + _varint(11) + b"\x01" + _zz(11)  # positive count -- undecoded shape
    blob = b"CPYUA 4.3811 222\n" + nm + b"\x0a\x05" + _varint(11) + body
    assert scan_report_columns(blob) == []


def test_opju_report_sheet_columns_wired_into_datastruct(tmp_path) -> None:
    """End-to-end: report_cols attach to origin_report_sheets, never
    .values/.labels, exactly like the .opj inline-text/report families."""
    from quantized.io.origin_project import read_origin_project

    strings = ["cell://RegStats.C1.N", "cell://RegStats.C1.DOF"]
    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("FitBook_A", [("fpc", 2)], _fpc_encode([1.0, 2.0]))
        + _opju_report_record("FitBook_M@2", strings)
    )
    ds = read_origin_project(_write(tmp_path, "report.opju", blob))
    assert ds.metadata["origin_report_sheets"] == {}  # primary book (sheet 1) is untouched


def test_opju_report_only_pseudo_book_still_surfaces(tmp_path) -> None:
    """A sheet made entirely of report-sheet columns (fitreport2.opju's
    FitNL1 -- 0 plausible-numeric columns of its own) still gets its own
    pseudo-book via read_origin_books, an empty-data DataStruct carrying
    only the report metadata."""
    from quantized.io.origin_project import read_origin_books

    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("FitBook_A", [("fpc", 2)], _fpc_encode([1.0, 2.0]))
        + _opju_report_record("FitBook_C@2", ["cell://Notes.Description"])
        + _opju_report_record("FitBook_H@2", ["cell://Parameters.B.Value"])
    )
    path = _write(tmp_path, "report_only.opju", blob)
    books = {b.metadata["origin_book"]: b for b in read_origin_books(path)}
    assert "FitBook" in books and "FitBook@2" in books
    report_book = books["FitBook@2"]
    assert report_book.values.shape == (0, 0)
    assert report_book.labels == ()
    assert report_book.metadata["origin_report_sheets"] == {
        "C": ["cell://Notes.Description"],
        "H": ["cell://Parameters.B.Value"],
    }
    names = {entry["name"] for entry in report_book.metadata["origin_books"]}
    assert names == {"FitBook", "FitBook@2"}


@pytest.mark.realdata
def test_realdata_fitreport2_report_sheets_recovered() -> None:
    """The known-content oracle (specimens/fitreport2.opju -- a linear fit
    x=1..8, slope -1.5, intercept 9.5; ground truth:
    specimens/ground_truth/fitreport2/structure.json): FitNL1's 28 report
    columns recover 26 of them (2 are the positive-segment shape, honestly
    dropped -- see test_opju_report_positive_segment_stays_an_honest_drop),
    as their own "FitBook@2" pseudo-book, matching the exact reference
    strings the fit's report sheet is known to hold."""
    from quantized.io.origin_project import read_origin_books

    src = _CORPUS / "specimens" / "fitreport2.opju"
    if not src.exists():
        pytest.skip("fitreport2.opju specimen not present")
    books = {b.metadata["origin_book"]: b for b in read_origin_books(src)}
    assert "FitBook@2" in books
    reports = books["FitBook@2"].metadata["origin_report_sheets"]
    assert len(reports) == 26  # 28 columns minus the 2 honestly-dropped ones
    assert books["FitBook@2"].values.shape == (0, 0)

    all_strings = {s for rows in reports.values() for s in rows if s}
    # the fit's slope/intercept parameters (Origin's default linear-model
    # names A=intercept, B=slope) are both individually addressable
    assert "cell://Parameters.A.Value" in all_strings
    assert "cell://Parameters.B.Value" in all_strings
    assert "cell://Notes.Equation" in all_strings
    assert "cell://RegStats.C1.ReducedChiSq" in all_strings
    # never leak into the numeric data contract
    assert "C" not in books["FitBook@2"].labels


def test_opj_drops_non_double_garbage_columns(tmp_path) -> None:
    """A text column's bytes reinterpret as absurd float64s — drop the column,
    never emit garbage (item 4's honest-absent contract; this byte shape
    matches neither the inline-text nor the report-sheet decode target)."""
    # Real text blocks are raw strings with no <u16 mask><f64> record structure
    # (constant numeric columns DO keep the 00-00 mask stride — hc2convert's
    # lock-in K/Q/R columns of repeated 2.0 — and must survive this gate).
    text_block = _block(b"Comment un" * 3)
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("Book1_B") + text_block
        + _zero()
        + _header("Book1_C") + _data([10.0, 20.0, 30.0])
    )
    ds = read_origin_project(_write(tmp_path, "mixed.opj", blob))
    labels = set(ds.labels) | {str(ds.metadata.get("x_column_name", ""))}
    assert "B" not in labels  # the garbage column is gone
    assert ds.values.shape[1] >= 1  # the real columns survive


def test_opj_decodes_inline_text_column_as_metadata(tmp_path) -> None:
    """Plan item 4 (decode half): a short "Text & Numeric" column — every
    record's 8-byte value area is a NUL-terminated string + tag byte, the
    shape validated against hc2convert.opj's 58 fit-failure "NaN" columns —
    decodes into origin_text_columns metadata, never into .values/.labels
    (the DataStruct contract is numeric)."""
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("Book1_B") + _data([10.0, 20.0, 30.0])
        + _zero()
        + _header("Book1_C") + _text_data(["NaN", "NaN", "NaN"])
    )
    ds = read_origin_project(_write(tmp_path, "text_col.opj", blob))
    assert "C" not in ds.labels
    assert ds.values.shape == (3, 1)  # only B is a real value column
    assert ds.metadata["origin_text_columns"] == {"C": ["NaN", "NaN", "NaN"]}


def test_opj_inline_text_supports_varying_short_strings(tmp_path) -> None:
    """Not hardcoded to the literal string "NaN" — any <=6-char printable
    string in the validated tag shape decodes, and a 0x00 tag byte (plain
    zero padding, no sentinel tag) is accepted too."""
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("Book1_B") + _text_data(["low", "mid", "hi"], tag=0x00)
    )
    ds = read_origin_project(_write(tmp_path, "varied_text.opj", blob))
    assert ds.metadata["origin_text_columns"] == {"B": ["low", "mid", "hi"]}


def test_opj_inline_text_overflow_stays_an_honest_drop(tmp_path) -> None:
    """A string too long to fit one 8-byte value slot, in a shape that ALSO
    isn't the wider report-sheet record (no `0x0001` mask stride) -- stays
    an honest drop rather than a partial/misaligned decode. The genuine
    FitLinear/NLFit report-sheet overflow case (Origin's own `0x0001`-mask
    wide record) is what `decode_report_strings` now recovers instead."""
    overflow = _block(b"Comment un")  # 8-byte value has no NUL in range
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Book1_B") + overflow
    )
    ds = read_origin_project(_write(tmp_path, "overflow.opj", blob))
    assert ds.metadata.get("origin_text_columns", {}) == {}
    assert ds.metadata.get("origin_report_sheets", {}) == {}
    assert "B" not in ds.labels


def test_opj_text_columns_grouped_per_book(tmp_path) -> None:
    """Inline-text columns are grouped into the right book, same rule as
    numeric columns (read_origin_books, plan item 3)."""
    from quantized.io.origin_project import read_origin_books

    blob = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 32) + _zero()
        + _header("Alpha_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Alpha_B") + _text_data(["NaN", "NaN"])
        + _zero()
        + _header("Beta_A") + _data([3.0, 4.0, 5.0])
    )
    path = _write(tmp_path, "grp.opj", blob)
    books = {b.metadata["origin_book"]: b for b in read_origin_books(path)}
    assert books["Alpha"].metadata["origin_text_columns"] == {"B": ["NaN", "NaN"]}
    assert books["Beta"].metadata["origin_text_columns"] == {}


# ── synthetic .opj report-sheet columns (plan item 4, report-sheet residue) ──


def test_opj_decodes_report_sheet_columns_as_metadata(tmp_path) -> None:
    """A FitLinear/NLFit-style report column whose cells hold
    ``cell://...`` reference strings too long for `decode_inline_text`'s
    8-byte value area decodes via the WIDER, column-specific record width
    `decode_report_strings` detects -- attaching to
    ``origin_report_sheets`` metadata, never `.values`/`.labels`."""
    strings = ["cell://Parameters.Slope.Value", "", "cell://Parameters.Intercept.Value"]
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0, 3.0])
        + _zero()
        + _header("Book1_B") + _report_data(strings, width=40)  # 3 rows x 40 = 120, %10==0
    )
    ds = read_origin_project(_write(tmp_path, "report_col.opj", blob))
    assert "B" not in ds.labels
    assert ds.values.shape == (3, 0)  # only the x column decoded as data
    assert ds.metadata["origin_report_sheets"] == {"B": strings}
    assert ds.metadata.get("origin_text_columns", {}) == {}


def test_opj_report_sheet_columns_never_collide_with_inline_text(tmp_path) -> None:
    """Both non-double shapes coexist in one book without cross-contaminating
    each other's metadata key."""
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _block(b"\x00" * 32)
        + _zero()
        + _header("Book1_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Book1_B") + _text_data(["NaN", "NaN"])
        + _zero()
        + _header("Book1_C")
        + _report_data(["cell://Notes.Equation", "cell://Notes.Model"], width=30)  # 2x30=60
    )
    ds = read_origin_project(_write(tmp_path, "mixed_nondouble.opj", blob))
    assert ds.metadata["origin_text_columns"] == {"B": ["NaN", "NaN"]}
    assert ds.metadata["origin_report_sheets"] == {
        "C": ["cell://Notes.Equation", "cell://Notes.Model"]
    }
    assert "B" not in ds.labels and "C" not in ds.labels


def test_opj_report_only_pseudo_book_still_surfaces(tmp_path) -> None:
    """A sheet made entirely of report-sheet columns (no plausible-numeric
    column of its own -- Origin's real "FitNL"-style report sheets commonly
    look like this, see the hc2convert ``Table3``/``Table15``/``Table17``
    realdata anchor) still gets its own pseudo-book: an empty-data
    DataStruct carrying only the report metadata, not silently dropped."""
    from quantized.io.origin_project import read_origin_books

    blob = (
        b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * 32) + _zero()
        + _header("Book1_A") + _data([1.0, 2.0])
        + _zero()
        + _header("Book1_A@2") + _report_data(["cell://Notes.Description"], width=30)  # 1x30
        + _zero()
        + _header("Book1_B@2")
        + _report_data(["cell://Parameters.Slope.Value"], width=40)  # 1x40
    )
    path = _write(tmp_path, "report_only.opj", blob)
    books = {b.metadata["origin_book"]: b for b in read_origin_books(path)}
    assert "Book1" in books and "Book1@2" in books
    report_book = books["Book1@2"]
    assert report_book.values.shape == (0, 0)
    assert report_book.labels == ()
    assert report_book.metadata["origin_report_sheets"] == {
        "A": ["cell://Notes.Description"],
        "B": ["cell://Parameters.Slope.Value"],
    }
    # no window-section metadata in this synthetic blob -> falls back to the
    # raw pseudo-book key, same fallback rule as a normal (non-empty) book
    assert report_book.metadata["origin_book_long"] == "Book1@2"
    # the inventory lists the report-only pseudo-book too, not just Book1
    names = {entry["name"] for entry in report_book.metadata["origin_books"]}
    assert names == {"Book1", "Book1@2"}


# ── synthetic .opju windows-section names/units (plan item 10) ───────────────

_OPJU_MARK = {"X": b"\x21\x51", "Y": b"\x21\x61", "Y-error": b"\x30\x61"}


def _opju_window_section(book: str, columns: list[tuple[str, str, str, str, str]]) -> bytes:
    """A synthetic CPYUA windows-section run: a book-header anchor
    (`<len=namelen+2> 00 00 <name>`, the manually-typed-sheet form) followed by
    one designation-marker + label record per column, matching the byte shape
    pinned in `docs/origin_re/opju_container.md` (marker immediately followed
    by `<len:varint><chunks: <len:u8><data>>` whose concatenated chunk data
    is `<LongName\\r\\nUnit\\r\\nComment><NUL>` — the chunked-string grammar
    measured on the ``long_comment.opju`` specimen (§13.2 #13: non-final
    chunks are exactly 127 bytes; the short single-chunk case is the
    common one) — or a 3-byte empty placeholder `02 01 00` for an
    unlabeled column."""
    book_b = book.encode("latin1")
    out = bytes([len(book_b) + 2]) + b"\x00\x00" + book_b
    for _short, desig, long_name, unit, comment in columns:
        out += _OPJU_MARK[desig]
        text = "\r\n".join([long_name, unit, comment]).rstrip("\r\n")
        if text:
            body = text.encode("latin1") + b"\x00"
            chunks = b"".join(
                bytes([len(body[i : i + 127])]) + body[i : i + 127]
                for i in range(0, len(body), 127)
            )
            assert len(chunks) < 0x80, "extend to a 2-byte varint for long fixtures"
            out += bytes([len(chunks)]) + chunks
        else:
            out += b"\x02\x01\x00"
    return out


def test_opju_windows_section_supplies_names_units_and_x_designation() -> None:
    """The CPYUA windows-section marker+label grammar (plan item 10)."""
    from quantized.io.origin_project.opj import _group
    from quantized.io.origin_project.opju_codec import scan_columns
    from quantized.io.origin_project.windows_opju import opju_window_metadata

    x_values = [float(i) for i in range(1, 9)]
    y_values = [111.125 * (i + 1) for i in range(8)]
    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("RBook_A", [("fpc", 8)], _fpc_encode(x_values))
        + _opju_record("RBook_B", [("fpc", 8)], _fpc_encode(y_values))
        + _opju_window_section(
            "RBook",
            [
                ("A", "X", "Field", "Oe", ""),
                ("B", "Y", "Moment", "emu", "As deposited"),
            ],
        )
    )
    cols = scan_columns(blob)
    books = _group(cols)
    meta = opju_window_metadata(blob, {k: [c for c, _ in v] for k, v in books.items()})
    assert set(meta) == {"RBook"}
    rbook = meta["RBook"]
    assert rbook.columns["A"].designation == "X"
    assert rbook.columns["A"].long_name == "Field"
    assert rbook.columns["A"].unit == "Oe"
    assert rbook.columns["B"].designation == "Y"
    assert rbook.columns["B"].long_name == "Moment"
    assert rbook.columns["B"].unit == "emu"
    assert rbook.columns["B"].comment == "As deposited"


def test_opju_windows_section_reader_wires_labels_into_datastruct(tmp_path) -> None:
    """End to end: `read_opju_books` picks up real labels instead of A/B fallback."""
    from quantized.io.origin_project import read_origin_books

    x_values = [float(i) for i in range(1, 9)]
    y_values = [111.125 * (i + 1) for i in range(8)]
    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("RBook_A", [("fpc", 8)], _fpc_encode(x_values))
        + _opju_record("RBook_B", [("fpc", 8)], _fpc_encode(y_values))
        + _opju_window_section(
            "RBook",
            [
                ("A", "X", "Field", "Oe", ""),
                ("B", "Y", "Moment", "emu", ""),
            ],
        )
    )
    books = read_origin_books(_write(tmp_path, "named.opju", blob))
    assert len(books) == 1
    ds = books[0]
    assert ds.labels == ("Moment",)
    assert ds.units == ("emu",)
    assert ds.metadata["x_column_long"] == "Field"
    assert ds.metadata["x_unit"] == "Oe"


def test_opju_windows_section_unlabeled_column_keeps_letter_fallback() -> None:
    """No label record (the 3-byte empty placeholder) -> honest A/B fallback,
    never a guess -- mirrors real unlabeled Y columns (e.g. XAS's column B)."""
    from quantized.io.origin_project.opj import _group
    from quantized.io.origin_project.opju_codec import scan_columns
    from quantized.io.origin_project.windows_opju import opju_window_metadata

    values_a = [float(i) for i in range(1, 9)]
    values_b = [2.0 * i for i in range(1, 9)]
    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("TBook_A", [("fpc", 8)], _fpc_encode(values_a))
        + _opju_record("TBook_B", [("fpc", 8)], _fpc_encode(values_b))
        + _opju_window_section(
            "TBook",
            [
                ("A", "X", "Energy", "eV", ""),
                ("B", "Y", "", "", ""),  # no label at all
            ],
        )
    )
    cols = scan_columns(blob)
    books = _group(cols)
    meta = opju_window_metadata(blob, {k: [c for c, _ in v] for k, v in books.items()})
    tbook = meta["TBook"]
    assert tbook.columns["A"].long_name == "Energy"
    assert tbook.columns["B"].long_name == ""  # honest fallback, not guessed


def test_opju_windows_section_multi_book_names_stay_isolated() -> None:
    """Plan item 19 gap fill: `opju_window_metadata`'s per-book anchor cursor
    (search_from advances past each resolved book) keeps two books' marker
    runs from bleeding into each other -- previously only single-book blobs
    were exercised synthetically here."""
    from quantized.io.origin_project.opj import _group
    from quantized.io.origin_project.opju_codec import scan_columns
    from quantized.io.origin_project.windows_opju import opju_window_metadata

    x1 = [float(i) for i in range(1, 9)]
    y1 = [111.125 * (i + 1) for i in range(8)]
    x2 = [float(i) for i in range(1, 6)]
    y2 = [2.5 * (i + 1) for i in range(5)]
    blob = (
        b"CPYUA 4.3811 222\n"
        + _opju_record("RBook_A", [("fpc", 8)], _fpc_encode(x1))
        + _opju_record("RBook_B", [("fpc", 8)], _fpc_encode(y1))
        + _opju_record("SBook_A", [("fpc", 5)], _fpc_encode(x2))
        + _opju_record("SBook_B", [("fpc", 5)], _fpc_encode(y2))
        + _opju_window_section(
            "RBook", [("A", "X", "Field", "Oe", ""), ("B", "Y", "Moment", "emu", "")]
        )
        + b"\x00" * 700  # intervening content (>_MAX_GAP) so RBook's marker run
        # doesn't greedily swallow SBook's markers too -- mirrors the real file
        # layout, where other sections separate each book's window run
        + _opju_window_section(
            "SBook", [("A", "X", "Cycle", "n", ""), ("B", "Y", "Count", "counts", "")]
        )
    )
    cols = scan_columns(blob)
    books = _group(cols)
    meta = opju_window_metadata(blob, {k: [c for c, _ in v] for k, v in books.items()})
    assert set(meta) == {"RBook", "SBook"}
    assert meta["RBook"].columns["B"].long_name == "Moment"
    assert meta["RBook"].columns["B"].unit == "emu"
    assert meta["SBook"].columns["B"].long_name == "Count"
    assert meta["SBook"].columns["B"].unit == "counts"


def test_stray_wrecked_cells_salvage_not_reject(tmp_path) -> None:
    """A real double column with a couple of junk denormal cells is salvaged
    (junk -> NaN) instead of dropped whole — but only as a LAST resort, after
    the text/report decoders pass (order preserves plan item 4's families).
    Measured case: XRD.opj Book6_A (1543 values + 4 denormals)."""
    import struct

    good = [20.0 + 0.1 * i for i in range(400)]
    records = bytearray()
    for i, v in enumerate(good):
        records += b"\x00\x00" + struct.pack("<d", 1e-305 if i == 7 else v)
    data = (
        _synthetic_opj()
        + _zero()
        + _header("Book9_A")
        + _block(bytes(records))
    )
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_write(tmp_path, "salvage2.opj", data))
    b9 = next(b for b in books if b.metadata["origin_book"] == "Book9")
    col = b9.time  # single column becomes x
    import numpy as np

    assert np.isnan(col[7])  # the junk cell is masked, not kept
    assert np.isfinite(col).sum() == 399


def test_many_wrecked_cells_still_reject(tmp_path) -> None:
    """>4 wrecked cells (or >0.5%) keeps the honest drop — true garbage
    (text/int reinterpretations run >=5% wrecked corpus-wide) never returns."""
    import struct

    records = bytearray()
    for i in range(400):
        v = 1e-305 if i % 50 == 0 else 20.0 + 0.1 * i  # 8 wrecked cells
        records += b"\x00\x00" + struct.pack("<d", v)
    data = _synthetic_opj() + _zero() + _header("Book9_A") + _block(bytes(records))
    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(_write(tmp_path, "garbage.opj", data))
    assert all(b.metadata["origin_book"] != "Book9" for b in books)


@pytest.mark.realdata
def test_realdata_xrd_book6_two_theta_salvaged() -> None:
    """XRD.opj Book6 (oracle: sheet GGG_YIG60nm, 21154 rows, A/B/C =
    #Theta/I/dI) imports as x axis 10..120° — the cross-book Graph2/Graph4
    overlays need it. (The pre-2026-07-06 corpus file's stray-denormal
    salvage behaviour this test used to pin is covered by the synthetic
    garbage-cell tests.)"""
    src = _CORPUS / "XRD.opj"
    if not src.exists():
        pytest.skip("Origin corpus not present")
    import numpy as np

    from quantized.io.origin_project import read_origin_books

    books = read_origin_books(src)
    b6 = next(b for b in books if b.metadata["origin_book"] == "Book6")
    assert b6.metadata["x_column_name"] == "A"
    assert list(b6.metadata["origin_column_names"]) == ["B", "C"]
    assert 9.9 < float(np.nanmin(b6.time)) < 10.1
    assert 119.9 < float(np.nanmax(b6.time)) < 120.1
    assert b6.time.shape[0] == 21154  # oracle nrows


def test_results_log_recovered_from_project(tmp_path) -> None:
    """Timestamped analysis records land in metadata['origin_results_log']
    (plan item 6, log half); projects without a log get no key at all."""
    log_text = (
        b'[5/6/2019 15:16:34 "" (2458609)]\r\n'
        b"subtract_line(subtract_line)\r\n"
        b'  Input\r\n    iy(Input) = [Book4]Sheet1!(C"H",M)\r\n'
    )
    blob = _synthetic_opj() + _block(log_text)
    ds = read_origin_project(_write(tmp_path, "logged.opj", blob))
    assert "subtract_line" in str(ds.metadata["origin_results_log"])
    assert "[Book4]Sheet1" in str(ds.metadata["origin_results_log"])

    plain = read_origin_project(_write(tmp_path, "plain.opj", _synthetic_opj()))
    assert "origin_results_log" not in plain.metadata
    # OriginStorage XML / LabTalk text without a timestamp header never matches
    noisy = _synthetic_opj() + _block(b"<OriginStorage><Notes NodeID='1'/></OriginStorage>" * 3)
    ds2 = read_origin_project(_write(tmp_path, "noisy.opj", noisy))
    assert "origin_results_log" not in ds2.metadata


@pytest.mark.realdata
def test_realdata_moke_results_log() -> None:
    """Moke.opj's real analysis log (subtract_line provenance) is recovered,
    both as raw text and as structured per-operation records (plan item 22)."""
    src = _CORPUS / "Moke.opj"
    if not src.exists():
        pytest.skip("Origin corpus not present")
    ds = read_origin_project(src)
    log = str(ds.metadata.get("origin_results_log", ""))
    assert "subtract_line" in log and "[Book4]Sheet1" in log

    records = ds.metadata.get("origin_results_log_records", [])
    assert len(records) >= 1
    assert any(r["operation"] == "subtract_line" for r in records)
    assert any(
        "[Book4]Sheet1" in value
        for r in records
        for section in r["params"].values()
        for value in section.values()
    )


def test_parse_results_log_structured_records() -> None:
    """Unit test for the parser itself (plan item 22): operation + Input/Output
    params, a record with no operation line, and a malformed trailing line
    that stays in "extra" rather than being dropped."""
    from quantized.io.origin_project.notes import parse_results_log

    log_text = (
        '[5/6/2019 15:16:34 "" (2458609)]\n'
        "subtract_line(subtract_line)\n"
        "  Input\n"
        '    iy(Input) = [Book4]Sheet1!(C"H",M)\n'
        "    x1(Start X) = -3789.29580\n"
        "  Output\n"
        '    oy(Output) = [Book4]Sheet1!(C"H",N"Subtracted Data")\n'
        "??? not a real line ???\n"
        '[5/7/2019 9:00:00 "" (2458611)]\n'
        "  Input\n"
        "    a(A) = 1\n"
    )
    records = parse_results_log(log_text)
    assert len(records) == 2

    r0 = records[0]
    assert r0["timestamp"] == "5/6/2019 15:16:34"
    assert r0["operation"] == "subtract_line"
    assert r0["params"]["Input"]["iy"] == '[Book4]Sheet1!(C"H",M)'
    assert r0["params"]["Input"]["x1"] == "-3789.29580"
    assert r0["params"]["Output"]["oy"] == '[Book4]Sheet1!(C"H",N"Subtracted Data")'
    assert r0["extra"] == ["??? not a real line ???"]

    # a record with no operation line still yields its timestamp
    r1 = records[1]
    assert r1["timestamp"] == "5/7/2019 9:00:00"
    assert r1["operation"] == ""
    assert r1["params"]["Input"]["a"] == "1"
    assert "extra" not in r1  # nothing malformed here, so no empty key


def test_parse_results_log_empty_text_yields_no_records() -> None:
    from quantized.io.origin_project.notes import parse_results_log

    assert parse_results_log("") == []
    assert parse_results_log("no timestamp headers here at all") == []


def test_results_log_records_attached_alongside_raw_text(tmp_path) -> None:
    """Wiring test: `_with_provenance` attaches the parsed records only when
    the raw log text is present AND parses at least one record."""
    log_text = (
        b'[5/6/2019 15:16:34 "" (2458609)]\r\n'
        b"subtract_line(subtract_line)\r\n"
        b'  Input\r\n    iy(Input) = [Book4]Sheet1!(C"H",M)\r\n'
    )
    blob = _synthetic_opj() + _block(log_text)
    ds = read_origin_project(_write(tmp_path, "logged2.opj", blob))
    records = ds.metadata["origin_results_log_records"]
    assert len(records) == 1
    assert records[0]["operation"] == "subtract_line"
    assert records[0]["params"]["Input"]["iy"] == '[Book4]Sheet1!(C"H",M)'

    plain = read_origin_project(_write(tmp_path, "plain2.opj", _synthetic_opj()))
    assert "origin_results_log_records" not in plain.metadata


def _leb128(n: int) -> bytes:
    """LEB128 varint (matches the ``.opju`` note text-length prefix)."""
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | 0x80 if n else b)
        if not n:
            return bytes(out)


def _notes_record(name: str, text: str) -> bytes:
    """The contiguous ``93 <nl> <name> 00 0a <tl-varint> <text> 00`` framing."""
    nb = name.encode("utf-8")
    tb = text.replace("\n", "\r\n").encode("utf-8")
    return (
        bytes([0x93, len(nb) + 1])
        + nb
        + b"\x00"
        + b"\x0a"
        + _leb128(len(tb) + 1)
        + tb
        + b"\x00"
    )


def test_notes_windows_recovered_from_synthetic() -> None:
    """A CPYUA notes window (name + free text) is recovered by exact framing;
    OriginStorage XML and lone 0x93 bytes never masquerade as a note."""
    from quantized.io.origin_project.notes import notes_windows

    blob = (
        b"\x00\x01\x02"
        + _notes_record("NProbe", "QZNOTE line one: sample MnN 30nm\nQZNOTE line two: 300K")
        + b"\xff\xfe"
    )
    notes = notes_windows(blob)
    assert set(notes) == {"NProbe"}
    assert notes["NProbe"].split("\n") == [
        "QZNOTE line one: sample MnN 30nm",
        "QZNOTE line two: 300K",
    ]

    # Internal storage text framed the same way is rejected by the junk filter.
    junk = bytes([0x93, 0x05]) + b"win\x00" + bytes([0x0A, 0x1F])
    junk += b"<OriginStorage><Notes/></O>\x00"
    assert notes_windows(junk) == {}
    # A bare 0x93 with no valid name/text chain yields nothing.
    assert notes_windows(b"\x93\x93\x93\x00\x0a\x00") == {}

    # A LONG note (>127 bytes -> 2-byte varint length) is recovered whole, and
    # real-note content (Windows paths, inequalities, degree sign) survives the
    # relaxed junk filter + UTF-8 decode (2026-07-06 notes_real.opju fixes).
    long_body = "Run at C:\\lab\\data\\run7.dat; T < 4 K, H > 2 T, tilt 45°. " * 6
    blob2 = b"\x00" + _notes_record("RealNotes", long_body) + b"\xff"
    got = notes_windows(blob2)
    assert set(got) == {"RealNotes"}
    assert got["RealNotes"] == long_body.replace("\n", "\n")
    assert "C:\\lab\\data" in got["RealNotes"] and "T < 4 K" in got["RealNotes"]
    assert "45°" in got["RealNotes"]  # UTF-8 degree sign
    assert len(long_body.encode("utf-8")) > 127  # exercises the 2-byte varint path


def test_tail_scan_start_excludes_bulk_region_before_margin() -> None:
    """Synthetic proof that the ``.opj`` tail restriction (perf fix: restrict
    provenance scans to the window tail) actually excludes a match placed
    deep inside the bulk-data block stream -- well before the structurally-
    derived tail boundary minus its safety margin -- while still finding a
    match placed after the true tail boundary. A no-op restriction (or one
    that silently full-scans) would make ``"early_op" not in restricted``
    fail; a too-aggressive cut would make ``"late_op" in restricted`` fail.
    """
    from quantized.io.origin_project.notes import _TAIL_SAFETY_MARGIN, results_log
    from quantized.io.origin_project.tree import _find_tail_start

    early = (
        b'[1/1/2001 0:00:00 "" (0)]\r\n'
        b"early_op(early_op)\r\n"
        b'  Input\r\n    iy(Input) = [Book1]Sheet1!(C"H",M)\r\n'
    )
    late = (
        b'[1/2/2001 0:00:00 "" (1)]\r\n'
        b"late_op(late_op)\r\n"
        b'  Input\r\n    iy(Input) = [Book1]Sheet1!(C"H",M)\r\n'
    )
    # One oversized (bigger than the safety margin) CPYA block holding `early`
    # near its start; `late` is appended AFTER the block closes, breaking the
    # block-stream framing so `_find_tail_start` stops exactly there.
    bulk_len = _TAIL_SAFETY_MARGIN + 512 * 1024
    bulk_payload = b"\x00" * 64 + early + b"\x00" * (bulk_len - 64 - len(early))
    blob = b"CPYA 4.3380 188 W64 #\n" + _block(bulk_payload) + late

    tail = _find_tail_start(blob)
    early_pos = blob.index(early)
    late_pos = blob.index(late)
    assert early_pos < tail - _TAIL_SAFETY_MARGIN  # sanity: truly outside the scan window
    assert late_pos >= tail  # sanity: truly inside the free-text tail

    full = results_log(blob, suffix="")
    assert "early_op" in full and "late_op" in full  # unrestricted scan sees both

    restricted = results_log(blob, suffix=".opj")
    assert "late_op" in restricted
    assert "early_op" not in restricted


def test_tail_scan_start_full_scan_for_opju_and_unknown_suffix() -> None:
    """``.opju`` (no equivalent block-stream boundary function) and any other
    suffix always scan the whole buffer -- only ``.opj`` gets the tail
    restriction (see ``notes.py``'s ``_tail_scan_start`` docstring)."""
    from quantized.io.origin_project.notes import _tail_scan_start

    blob = b"CPYA 4.3380 188 W64 #\n" + _block(b"\x00" * (3 * 1024 * 1024)) + b"tail marker"
    assert _tail_scan_start(blob, ".opju") == 0
    assert _tail_scan_start(blob, "") == 0
    assert _tail_scan_start(blob, ".unknown") == 0


def test_tail_scan_start_clamps_to_zero_for_small_files() -> None:
    """A ``.opj`` file smaller than the safety margin always scans from byte
    0 (``tail - margin`` would go negative) -- covers every small synthetic
    ``.opj`` blob built elsewhere in this test module."""
    from quantized.io.origin_project.notes import _tail_scan_start

    assert _tail_scan_start(_synthetic_opj(), ".opj") == 0


def test_tail_scan_start_falls_back_to_full_scan_on_unparseable_tail() -> None:
    """A buffer with no header line at all (so ``tree._find_tail_start`` can't
    even locate the block stream) degrades to a full scan rather than
    raising -- the same "degrade, never guess" contract as
    ``tree.opj_project_dates``/``tree.opj_folder_paths``."""
    from quantized.io.origin_project.notes import _tail_scan_start

    assert _tail_scan_start(b"no newline anywhere in this buffer at all", ".opj") == 0
    assert _tail_scan_start(b"", ".opj") == 0


@pytest.mark.realdata
def test_realdata_notes_probe_specimen() -> None:
    """The known-content notes specimen recovers its exact planted text and
    attaches it at metadata['origin_notes'] (plan item 6, notes half)."""
    src = _CORPUS / "specimens" / "notes_probe.opju"
    if not src.exists():
        pytest.skip("Origin notes specimen not present")
    ds = read_origin_project(src)
    notes = ds.metadata.get("origin_notes", {})
    assert "NProbe" in notes
    assert notes["NProbe"].split("\n") == [
        "QZNOTE line one: sample MnN 30nm",
        "QZNOTE line two: field sweep at 300K",
    ]


@pytest.mark.realdata
def test_realdata_long_notes_with_paths() -> None:
    """``notes_real.opju`` (a real 717-char note loaded via ``open -n``) is
    recovered whole: the 2-byte varint length is honored and the Windows path
    (backslashes) + inequalities survive the relaxed junk filter (2026-07-06)."""
    src = _CORPUS / "specimens" / "notes_real.opju"
    if not src.exists():
        pytest.skip("notes_real specimen not present on this machine")
    ds = read_origin_project(src)
    notes = ds.metadata.get("origin_notes", {})
    assert "RealNotes" in notes
    body = notes["RealNotes"]
    assert len(body) > 200  # the varint length worked (single-byte would truncate)
    assert "C:\\lab\\data" in body
    assert "T < 4 K" in body and "H > 2 T" in body


# ── unrecovered designated-X fallback (silent x-mislabel regression) ──────────


def test_build_book_unrecovered_x_falls_back_to_row_index() -> None:
    """A book that DECLARES an X column but whose X failed to decode (absent from
    ``cols``) must NOT promote a Y column to the x-axis — that silently relabels
    a measurement as the independent variable and drops the real X. It falls back
    to a synthetic 0..N-1 row index and keeps every decoded column as a value
    series. Regression for Moke.opj Book3 / the hc2convert.opj TDI-column class.
    """
    from quantized.io.origin_project.opj import _build_book
    from quantized.io.origin_project.windows import BookMeta, ColumnMeta

    meta = BookMeta(
        short="Book1",
        long_name="Book1",
        columns={
            "A": ColumnMeta("A", "X", "Temperature", "K", ""),  # declared X, never decodes
            "B": ColumnMeta("B", "Y", "Hex", "Oe", ""),
            "C": ColumnMeta("C", "Y", "Hc", "Oe", ""),
        },
    )
    cols = [("B", np.array([10.0, 20.0, 30.0])), ("C", np.array([1.0, 2.0, 3.0]))]
    ds = _build_book("Book1", cols, {"Book1": meta}, [], "origin_opj")

    assert np.array_equal(np.asarray(ds.time), np.array([0.0, 1.0, 2.0]))  # row index, not Hex
    assert ds.metadata["x_column_recovered"] is False
    assert ds.metadata["x_column_unrecovered"] == "Temperature"
    assert ds.metadata["x_column_long"] == "Row"
    assert set(ds.labels) == {"Hex", "Hc"}  # Hex preserved, not consumed as x
    assert ds.values.shape == (3, 2)


def test_build_book_declared_x_present_is_the_axis() -> None:
    """Control: when the declared X column DOES decode it is the x-axis and
    ``x_column_recovered`` is True (the common path stays unchanged)."""
    from quantized.io.origin_project.opj import _build_book
    from quantized.io.origin_project.windows import BookMeta, ColumnMeta

    meta = BookMeta(
        short="Book1",
        long_name="Book1",
        columns={
            "A": ColumnMeta("A", "X", "Temperature", "K", ""),
            "B": ColumnMeta("B", "Y", "Hex", "Oe", ""),
        },
    )
    cols = [("A", np.array([300.0, 310.0])), ("B", np.array([10.0, 20.0]))]
    ds = _build_book("Book1", cols, {"Book1": meta}, [], "origin_opj")

    assert np.array_equal(np.asarray(ds.time), np.array([300.0, 310.0]))
    assert ds.metadata["x_column_recovered"] is True
    assert ds.metadata["x_column_long"] == "Temperature"
    assert "x_column_unrecovered" not in ds.metadata
    assert ds.labels == ("Hex",)


def test_build_book_no_designations_keeps_first_col_default() -> None:
    """No windows designations at all → the first column stays the x-axis (the
    long-standing default) and nothing is flagged as lost."""
    from quantized.io.origin_project.opj import _build_book

    cols = [("A", np.array([1.0, 2.0])), ("B", np.array([3.0, 4.0]))]
    ds = _build_book("Book1", cols, {}, [], "origin_opj")

    assert np.array_equal(np.asarray(ds.time), np.array([1.0, 2.0]))
    assert ds.metadata["x_column_recovered"] is True
    assert "x_column_unrecovered" not in ds.metadata


# ── Origin rich-text (LabTalk escape) decoding for titles/legends ─────────────


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (r"2\g(q \(40))degrees)", "2θ (degrees)"),  # \(NN) nested inside \g(...)
        ("Intensity (arb. units)", "Intensity (arb. units)"),  # no escapes → unchanged
        (r"Resistance (\g(W))", "Resistance (Ω)"),  # Symbol W → capital Omega
        (r"H\-(c2)", "Hc₂"),  # subscript run
        (r"E\+(2)", "E²"),  # superscript run
        (r"\b(bold)\i( italic) tail", "bold italic tail"),  # styling stripped
        ("%(2)", "%(2)"),  # data reference, not rich-text → untouched
        (r"\(176)C", "°C"),  # char-code 176 = degree sign
        # \(xHHHH) hex form — Origin's Unicode escape, how a .opj-container
        # Save-As stores non-ANSI chars (seen live in hc2convert.opj):
        (r"\(x2225)", "∥"),  # ∥ (parallel)
        (r"H\-(c2\(x22A5)) (T)", "Hc₂⊥ (T)"),  # ⊥ nested in a subscript run
        (r"\(xZZ)", "(xZZ)"),  # malformed hex body → literal-paren degrade
        (r"\(x110000)", "(x110000)"),  # out of Unicode range → degrade, never chr() crash
        # control-inside-control nesting (seen live: Hc2 data.opju's
        # "\g(\i(m))\-(0)\i(H) (T)" x_title) — the inner \i(...) run must
        # resolve (dropping its own styling) BEFORE the outer \g(...) maps
        # the result through the Symbol-font table.
        (r"\g(\i(m))\-(0)\i(H) (T)", "μ₀H (T)"),
        (r"\g(\i(m))\-(0)\i(H)\-(c2\(x22A5)) (T)", "μ₀Hc₂⊥ (T)"),
        # An unrecognized 2-letter control (real corpus form, MnN_Diffusion_PNR
        # .opj: "\ad(A)", intended meaning undecoded/undocumented) must degrade
        # like every other unknown control — drop the wrapper, keep the inner
        # text — never raise and never leak the literal escape.
        (r"10\+(-6) \ad(A)\+(-2)", "10⁻⁶ A⁻²"),
        (r"\c3(red text)", "red text"),  # numbered colour control → text kept
        ("", ""),
    ],
)
def test_clean_richtext(raw: str, expected: str) -> None:
    from quantized.io.origin_project.origin_richtext import clean_richtext

    assert clean_richtext(raw) == expected


def test_clean_richtext_malformed_degrades_gracefully() -> None:
    """An unterminated / nonsense escape returns something (never raises), and a
    plain string is returned unchanged."""
    from quantized.io.origin_project.origin_richtext import clean_richtext

    assert clean_richtext("no escapes here") == "no escapes here"
    # unterminated run: must not raise, and must not lose the visible text
    assert "tail" in clean_richtext(r"\g(q tail")


def test_build_book_translates_column_richtext() -> None:
    """Column Long Name / Unit / Comment and the book's own display title are
    Origin LabTalk *label* fields exactly like a graph axis title — a user can
    type the same ``\\+(...)``/``\\g(...)`` escapes into any of them. Confirmed
    live in the corpus: ``MnN_Diffusion_PNR.opj``'s "Nuclear SLD" books carry a
    Unit of ``10\\+(-6) A\\+(-2)``, which used to leak straight through
    `.units` (and `x_unit`/`x_column_unit`) into the frontend's
    ``${label} (${unit})`` axis/legend composition — the raw-escape bug this
    test pins shut, at the single `_build_book` chokepoint shared by ``.opj``
    and ``.opju`` (`opju.py` reuses it verbatim)."""
    from quantized.io.origin_project.opj import _build_book
    from quantized.io.origin_project.windows import BookMeta, ColumnMeta

    meta = BookMeta(
        short="Book1",
        long_name=r"Sample \g(g) run",  # book display title can carry escapes too
        columns={
            "A": ColumnMeta("A", "X", r"Q (nm\+(-1))", r"nm\+(-1)", ""),
            "B": ColumnMeta(
                "B", "Y", "Nuclear SLD", r"10\+(-6) A\+(-2)", r"\i(fit) residual"
            ),
        },
    )
    cols = [("A", np.array([0.1, 0.2])), ("B", np.array([1.0, 2.0]))]
    ds = _build_book("Book1", cols, {"Book1": meta}, [], "origin_opj")

    assert ds.labels == ("Nuclear SLD",)
    assert ds.units == ("10⁻⁶ A⁻²",)
    assert ds.metadata["x_column_long"] == "Q (nm⁻¹)"
    assert ds.metadata["x_unit"] == "nm⁻¹"
    assert ds.metadata["x_column_unit"] == "nm⁻¹"
    assert ds.metadata["origin_book_long"] == "Sample γ run"
    assert ds.metadata["column_comments"]["B"] == "fit residual"


def test_inventory_translates_book_long_name() -> None:
    """`_inventory` (the per-book listing in ``metadata["origin_books"]``,
    read by the Library/worksheet tabs) must decode a book's display title
    the same as `_build_book`'s own `origin_book_long` — one book's raw
    LabTalk title should never show cleaned in one place and escaped in
    another."""
    from quantized.io.origin_project.opj import _group, _inventory
    from quantized.io.origin_project.windows import BookMeta

    meta = BookMeta(short="Book1", long_name=r"Sample \g(g) run", columns={})
    books = _group([("Book1_A", np.array([1.0, 2.0]))])
    inventory = _inventory(books, {"Book1": meta})
    assert inventory[0]["long_name"] == "Sample γ run"

    # the report-sheet-only branch (a pseudo-book with zero plausible-numeric
    # columns) uses the same lookup and must decode identically.
    inventory2 = _inventory(OrderedDict(), {"Book1": meta}, report_only={"Book1": []})
    assert inventory2[0]["long_name"] == "Sample γ run"


def _mk_book(name: str, *, values: np.ndarray, labels: list[str], **meta: object) -> DataStruct:
    time = np.arange(values.shape[0], dtype=float) if values.size else np.empty(0)
    return DataStruct.create(
        time,
        values,
        labels=labels,
        units=[""] * len(labels),
        metadata={"origin_book": name, **meta},
    )


def test_drop_empty_library_books_hides_report_shells() -> None:
    # A real data book, an empty fit-report shell (report_sheets metadata only),
    # and a text-only book (empty numeric values but real text content).
    data = _mk_book("Book1", values=np.array([[1.0], [2.0]]), labels=["A"])
    shell = _mk_book(
        "Book1@2",
        values=np.empty((0, 0)),
        labels=[],
        origin_report_sheets={"C": ["cell://Parameters.A.Value"]},
    )
    text = _mk_book(
        "Notes", values=np.empty((0, 0)), labels=[], origin_text_columns={"A": ["hello"]}
    )
    kept = drop_empty_library_books([data, shell, text])
    # The report shell is gated; the data book and the text-only book survive.
    assert [b.metadata["origin_book"] for b in kept] == ["Book1", "Notes"]


def test_drop_empty_library_books_never_returns_empty() -> None:
    # A degenerate all-empty project must pass through unchanged (better to show
    # the empty shells than an empty Library).
    shell = _mk_book("X@2", values=np.empty((0, 0)), labels=[], origin_report_sheets={"C": []})
    result = drop_empty_library_books([shell])
    assert len(result) == 1 and result[0] is shell


def test_drop_empty_library_books_gates_all_nan_book() -> None:
    # A book whose only column is entirely NaN carries no plottable data.
    nan_book = _mk_book("Empty", values=np.full((3, 1), np.nan), labels=["A"])
    data = _mk_book("Real", values=np.array([[1.0], [2.0]]), labels=["A"])
    kept = drop_empty_library_books([nan_book, data])
    assert [b.metadata["origin_book"] for b in kept] == ["Real"]


def test_designation_set_matches_frontend_fixture() -> None:
    """Booked finding: `frontend/src/lib/columnmeta.ts`'s designation set used
    to accept "Label"/"Disregard" (capitalized) and had no "Z" member at all
    -- none of which this module's own `_DESIGNATION` enum ever emits, so a
    book designated entirely out of disregard/label/Z had EVERY designation
    silently fail to parse on the frontend, defeating
    lib/originBookRoles.ts's Origin-authoritative error-role derivation.
    Pins this module's value set against the SAME shared fixture
    `columnmeta.test.ts`'s "ORIGIN_DESIGNATIONS -- frontend/backend parity"
    test reads, so the two can never drift apart silently again."""
    from quantized.io.origin_project.windows import _DESIGNATION

    fixture = json.loads(
        (Path(__file__).parent / "fixtures" / "wire" / "origin_designations.json").read_text()
    )
    assert sorted(_DESIGNATION.values()) == sorted(fixture)


def test_opju_designation_set_is_a_subset_of_the_shared_fixture() -> None:
    """The `.opju` readers decode designations INDEPENDENTLY of `windows.py`
    (different container): the record code table (`opju_column_fixed.
    DESIGNATION_CODES`) and the marker sets (`opju_marker_designations`).
    The sibling test above pins only `windows.py`, so a string added to the
    `.opju` decoder alone -- or a rename on one side only -- would still reach
    the frontend unrecognised and re-open the exact silent-parse-to-
    `undefined` hole this fixture exists to close. Since decode-plan item 72
    the `.opju` code table is the full nine-code set, so this is equality."""
    from quantized.io.origin_project.opju_column_fixed import DESIGNATION_CODES
    from quantized.io.origin_project.opju_marker_designations import MARKER_DESIGNATIONS

    fixture = json.loads(
        (Path(__file__).parent / "fixtures" / "wire" / "origin_designations.json").read_text()
    )
    assert set(DESIGNATION_CODES.values()) == set(fixture)
    assert set().union(*MARKER_DESIGNATIONS.values()) <= set(fixture)


@pytest.mark.realdata
def test_realdata_opj_legend_title_suppressed_no_scan_noise() -> None:
    """decode #52: the `.opj` decoder ships legend_title == "" — its legend
    bucket is a HEURISTIC printable scan that a title parse can't separate from
    noise. Anchors the two corpus false positives the sweep found (a results-log
    record + binary junk), locking the honest-gap suppression against a future
    regression that would re-enable `.opj` title extraction."""
    from quantized.io.origin_project.figures import extract_figures

    for stem, graph in (("hc2convert", "Graph33"), ("XMCD", "Graph17")):
        src = _CORPUS / f"{stem}.opj"
        if not src.exists():
            pytest.skip(f"{stem}.opj not present on this machine")
        figs = {f["name"]: f for f in extract_figures(src.read_bytes())}
        assert figs[graph]["legend_title"] == ""
        # The real per-curve legend is untouched (labels still recovered).
        assert figs[graph]["legend_labels"]


def test_build_book_records_origin_labels_before_the_dedupe_suffix() -> None:
    """``origin_column_labels`` is Origin's own names, so a legend strips only
    the " (2)" DataStruct added to a repeat, never a genuine "Run (2)" (R-37)."""
    from quantized.io.origin_project.opj import _build_book
    from quantized.io.origin_project.windows import BookMeta, ColumnMeta

    longs = {"A": "T", "B": "Co", "C": "Co", "D": "Run", "E": "Run (2)"}
    meta = BookMeta(
        short="Book1",
        long_name="Book1",
        columns={
            c: ColumnMeta(c, "X" if c == "A" else "Y", n, "", "") for c, n in longs.items()
        },
    )
    cols = [(c, np.array([1.0, 2.0])) for c in "BCDE"]
    ds = _build_book("Book1", cols, {"Book1": meta}, [], "origin_opj")

    assert ds.labels == ("Co", "Co (2)", "Run", "Run (2)")  # DataStruct's own dedupe
    assert ds.metadata["origin_column_labels"] == ["Co", "Co", "Run", "Run (2)"]
