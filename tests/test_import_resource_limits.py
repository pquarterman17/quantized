"""Per-file resource limits of the importers: what a file declares, rather than
its size on disk, never decides how much memory or time an import takes."""

from __future__ import annotations

import io
import itertools
import re
import struct
import zipfile
import zlib
from functools import partial
from pathlib import Path
from typing import Any

import h5py
import numpy as np
import openpyxl
import pytest
from scipy.io import savemat
from scipy.sparse import csc_matrix

from quantized.io import _cell_forms, _hdf5_walk, _orso_yaml, _safe_xml, excel, jcamp, netcdf
from quantized.io import bruker_force as bruker
from quantized.io.matlab_mat import read_mat_books
from quantized.io.origin_project import figure_text as ft
from quantized.io.origin_project.opju_text_frames import _legend_labels
from quantized.recipe_run import parse_recipe
from test_io_bruker_force import _file as bruker_file

# --- NetCDF4: one budget over all datasets ---------------------------------


def _nc4(path: Path, count: int, size: int) -> Path:
    with h5py.File(path, "w") as f:
        for i in range(count):
            f[f"v{i}"] = np.arange(size, dtype=float)
    return path


def test_netcdf4_datasets_share_one_element_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(_hdf5_walk, "Budget", partial(_hdf5_walk.Budget, elements=100))
    assert netcdf.import_netcdf(_nc4(tmp_path / "under.nc", 4, 25)).time.size == 25
    with pytest.raises(ValueError, match="read budget"):
        netcdf.import_netcdf(_nc4(tmp_path / "over.nc", 5, 25))


def test_netcdf4_dataset_count_is_capped(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(netcdf, "MAX_DATASETS", 3)
    netcdf.import_netcdf(_nc4(tmp_path / "under.nc", 3, 5))
    with pytest.raises(ValueError, match="more than 3 datasets"):
        netcdf.import_netcdf(_nc4(tmp_path / "over.nc", 4, 5))


# --- JCAMP: one ordinate budget over all records ----------------------------


def _jdx(path: Path, records: int) -> Path:
    block = (
        "##TITLE= r{n}\n##JCAMP-DX= 4.24\n##FIRSTX= 1\n##LASTX= 9\n##NPOINTS= 9\n"
        "##XYDATA= (X++(Y..Y))\n1 A s\n##END=\n"  # "A" = 1, "s" = 9 of them
    )
    path.write_text("".join(block.format(n=n) for n in range(records)), encoding="utf-8")
    return path


def test_jcamp_records_share_one_ordinate_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(jcamp, "OrdinateBudget", partial(jcamp.OrdinateBudget, remaining=18))
    under = jcamp.import_jcamp_spectra(_jdx(tmp_path / "under.jdx", 2))
    assert [len(d.time) for d in under] == [9, 9]
    over = jcamp.import_jcamp_spectra(_jdx(tmp_path / "over.jdx", 3))
    assert len(over) == 2
    assert any("could not be read" in n for n in over[0].metadata["notes"])


# --- Bruker force: channels may name one block -------------------------------


def _bruker(tmp_path: Path, channels: int) -> Path:
    zs = np.r_[np.linspace(2000, 1300, 8), np.linspace(2000, 1300, 8)].astype(int)
    path = bruker_file(tmp_path, zs, zs, name=f"c{channels}.001")
    head, data = path.read_bytes()[:4096], path.read_bytes()[4096:]
    text = head.rstrip(b"\0").decode("latin-1")
    start = text.index("\\*Ciao force image list")
    one = text[start : text.index("\\*Ciao force image list", start + 1)]
    end = text.index("\\*File list end")
    text = text[:start] + one * channels + text[end:]
    size = (len(text) // 4096 + 1) * 4096
    text = text.replace("Data offset: 4096", f"Data offset: {size}")
    path.write_bytes(text.encode("latin-1").ljust(size, b"\0") + data)
    return path


def test_bruker_channel_count_is_capped(tmp_path: Path) -> None:
    assert bruker.import_bruker_force(_bruker(tmp_path, 256)).values.shape[0] == 16
    with pytest.raises(ValueError, match="more than 256 force channels"):
        bruker.import_bruker_force(_bruker(tmp_path, 257))


def test_bruker_total_samples_are_capped(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bruker, "MAX_TOTAL_SAMPLES", 48)
    bruker.import_bruker_force(_bruker(tmp_path, 3))
    with pytest.raises(ValueError, match="limit of 48 in total"):
        bruker.import_bruker_force(_bruker(tmp_path, 4))


def test_bruker_channels_with_their_own_data_are_not_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The sample limit never sits below what the stored data can hold."""
    path = _bruker(tmp_path, 4)
    path.write_bytes(path.read_bytes() + bytes(4 * 16 * 2))  # four channels' worth
    monkeypatch.setattr(bruker, "MAX_TOTAL_SAMPLES", 48)
    assert bruker.import_bruker_force(path).values.shape[0] == 16


def test_refusals_say_what_to_do(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValueError, match="Export fewer channels"):
        bruker.import_bruker_force(_bruker(tmp_path, 257))
    monkeypatch.setattr(bruker, "MAX_TOTAL_SAMPLES", 48)
    with pytest.raises(ValueError, match="export fewer channels or split the file"):
        bruker.import_bruker_force(_bruker(tmp_path, 4))


# --- Origin legends: a number sizes a list -----------------------------------


def test_a_legend_plot_number_past_1024_is_refused() -> None:
    assert len(ft._parse_legend_labels([r"\l(1024) a"])) == 1024
    assert ft._parse_legend_labels([r"\l(1) a", r"\l(1025) b"]) == []
    assert len(ft._parse_legend_layers([r"\l(1024.1024) a"])[1024]) == 1024
    assert ft._parse_legend_layers([r"\l(1.1025) a"]) == {}
    assert ft._parse_legend_layers([r"\l(1025.1) a"]) == {}
    assert len(_legend_labels([r"\l(1024) a"], gaps=True)) == 1024
    assert _legend_labels([r"\l(1025) a"], gaps=True) == []


# --- MAT v5: declared dimensions against the bytes present -------------------


def _el(kind: int, data: bytes) -> bytes:
    return struct.pack("<II", kind, len(data)) + data + b"\0" * (-len(data) % 8)


def _matrix(klass: int, dims: tuple[int, ...], body: bytes = b"", name: bytes = b"v") -> bytes:
    flags = _el(6, struct.pack("<II", klass, 0))
    return _el(14, flags + _el(5, struct.pack(f"<{len(dims)}i", *dims)) + _el(1, name) + body)


def _empty_struct(dims: tuple[int, ...], name: bytes = b"v") -> bytes:
    fields = _el(5, struct.pack("<i", 32)) + _el(1, b"")
    return _matrix(2, dims, fields, name)


def _held(member: bytes, name: bytes = b"v") -> bytes:
    """``member`` as the one field of a 1 x 1 struct: the importer loads that,
    so it is walked (a top-level cell, char or struct array is left out)."""
    fields = _el(5, struct.pack("<i", 32)) + _el(1, b"f".ljust(32, b"\0"))
    return _matrix(2, (1, 1), fields + member, name)


def _mat(path: Path, *variables: bytes, compress: bool = False, text: bytes = b"") -> Path:
    head = (text or b"MATLAB 5.0 MAT-file").ljust(124) + b"\x00\x01IM"
    good = _matrix(6, (1, 3), _el(9, np.arange(3.0).tobytes()), b"good")
    if compress:
        variables = tuple(
            struct.pack("<II", 15, len(z)) + z for z in (zlib.compress(v) for v in variables)
        )
    path.write_bytes(head + good + b"".join(variables))
    return path


def _notes(path: Path) -> str:
    return " ".join(read_mat_books(path)[0].metadata.get("notes", []))


BIG = (1 << 11, 1 << 10)  # 2**21 entries, past the 2**20 allowance


@pytest.mark.parametrize("compress", [False, True])
@pytest.mark.parametrize(
    "variable",
    [
        _empty_struct(BIG),
        _matrix(1, BIG),  # cell
        _matrix(4, BIG, _el(16, b"")),  # char
        _matrix(1, (1, 1), _empty_struct(BIG, b"")),  # nested
    ],
    ids=["struct", "cell", "char", "nested"],
)
def test_mat_dimensions_past_the_bytes_are_refused(
    tmp_path: Path, variable: bytes, compress: bool
) -> None:
    assert "not read" in _notes(_mat(tmp_path / "a.mat", _held(variable), compress=compress))
    # at top level it is left out unread, or (the nested one) walked as before
    top = _notes(_mat(tmp_path / "b.mat", variable, compress=compress))
    assert "not imported" in top or "not read" in top


def test_mat_allowance_is_shared_by_the_whole_file(tmp_path: Path) -> None:
    # each struct array declares 2**19 entries in under 100 bytes
    half = _empty_struct((1 << 9, 1 << 10))
    under = _mat(tmp_path / "under.mat", _held(half))
    assert "not read" not in _notes(under)
    over = _mat(tmp_path / "over.mat", *(_held(half, n) for n in (b"v", b"w", b"x")))
    assert "not read" in _notes(over)


def test_mat_version_5_is_recognised_as_scipy_does(tmp_path: Path) -> None:
    path = _mat(tmp_path / "a.mat", _held(_empty_struct(BIG)), text=b"MATLAB 7.0 MAT-file")
    assert "not read" in _notes(path)


def test_mat_compressed_element_holds_one_array_only(tmp_path: Path) -> None:
    inner = zlib.compress(_matrix(1, BIG))
    nested = struct.pack("<II", 15, len(inner)) + inner
    assert "one whole array" in _notes(_mat(tmp_path / "a.mat", nested, compress=True))


@pytest.mark.parametrize("compress", [False, True])
def test_mat_ordinary_containers_are_not_refused(tmp_path: Path, compress: bool) -> None:
    path = tmp_path / "ok.mat"
    cell = np.empty((2, 2), dtype=object)
    cell[:] = [["ab", np.arange(3)], [{}, np.zeros((0, 0))]]
    savemat(
        path,
        {
            "x": np.arange(4.0),
            "z": np.array([1 + 2j]),
            "s": {"a": np.arange(4.0), "b": {"c": "text", "d": cell}, "flag": True},
            "records": np.zeros((1, 3), dtype=[("p", "O"), ("q", "O")]),
            "words": np.array(["one", "two"]),
            "sp": {"m": csc_matrix((1 << 22, 2))},  # sparse dims are not dense
        },
        do_compression=compress,
    )
    books = read_mat_books(path)
    assert "not read" not in " ".join(books[0].metadata.get("notes", []))
    assert {"x", "a"} <= {label for b in books for label in b.labels}


# --- XML: element count --------------------------------------------------------


def test_xml_markup_count_is_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_safe_xml, "MAX_MARKUP", 6)
    _safe_xml.parse_untrusted_xml("<a><b/><b/><b/><b/></a>", "f", kind="XML")  # 6
    with pytest.raises(ValueError, match="too many XML elements"):
        _safe_xml.parse_untrusted_xml("<a><b/><b/><b/><b/><b/></a>", "f", kind="XML")


# --- xlsx: which parts skip the size cap ---------------------------------------


def _xlsx(path: Path, part: str, extra_types: tuple[str, ...]) -> Path:
    book = openpyxl.Workbook()
    book.active.append([1, 2])
    data = io.BytesIO()
    book.save(data)
    override = "".join(
        f'<Override PartName="/{part}" ContentType="{t}"/>' for t in extra_types
    )
    with zipfile.ZipFile(data) as src, zipfile.ZipFile(path, "w") as out:
        for name in src.namelist():
            body = src.read(name)
            if name == "[Content_Types].xml":
                body = body.replace(b"</Types>", override.encode() + b"</Types>")
            out.writestr(name, body)
        if part not in src.namelist():
            out.writestr(part, b" " * 20_000)
    return path


@pytest.mark.parametrize(
    ("part", "types"),
    [
        ("xl/other.xml", (excel._WORKSHEET_TYPE,)),
        ("xl/worksheets/sub/a.xml", (excel._WORKSHEET_TYPE,)),
        ("xl/worksheets/a.xml", (excel._WORKSHEET_TYPE, "application/xml")),
    ],
    ids=["outside", "nested", "second-type"],
)
def test_xlsx_only_plain_worksheet_parts_skip_the_size_cap(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, part: str, types: tuple[str, ...]
) -> None:
    monkeypatch.setattr(excel, "MAX_PART_BYTES", 19_999)
    with pytest.raises(ValueError, match="uncompressed"):
        excel.sheet_titles(_xlsx(tmp_path / "a.xlsx", part, types))


def test_xlsx_worksheet_part_still_skips_the_size_cap(tmp_path: Path) -> None:
    path = _xlsx(tmp_path / "a.xlsx", "xl/worksheets/a.xml", (excel._WORKSHEET_TYPE,))
    with zipfile.ZipFile(path) as zf:
        assert "xl/worksheets/a.xml" in excel._worksheet_parts(zf)
        assert "xl/worksheets/sheet1.xml" in excel._worksheet_parts(zf)


def test_xlsx_type_error_from_the_reader_is_a_value_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*args: Any, **kwargs: Any) -> Any:
        raise TypeError("unexpected keyword")

    path = _xlsx(tmp_path / "a.xlsx", "xl/workbook.xml", ())
    monkeypatch.setattr(excel.openpyxl, "load_workbook", fail)
    with pytest.raises(ValueError, match="not a readable"):
        excel.sheet_titles(path)


# --- accounting parentheses -----------------------------------------------------


def test_parentheses_match_as_the_pattern_they_replace() -> None:
    old = re.compile(r"^\(\s*(.+?)\s*\)$")
    for n in range(8):
        for chars in itertools.product("()a \n", repeat=n):
            text = "".join(chars).strip()
            m = old.match(text)
            assert _cell_forms._in_parens(text) == (m.group(1) if m else None), repr(text)


def test_a_long_run_of_blanks_in_parentheses_is_read() -> None:
    assert _cell_forms.unwrap("(" + " " * 200_000 + "1)").core == "1"
    assert _cell_forms.unwrap("(" + " " * 200_000 + "1").core.endswith("1")


# --- ORSO header flow collections ------------------------------------------------


def test_orso_wrapped_flow_collection_is_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_orso_yaml, "MAX_FLOW_CHARS", 20)
    under = ["a: [1,", "222222222,", "3]"]  # 20 characters once joined
    assert _orso_yaml.load_header(under) == {"a": [1, 222222222, 3]}
    with pytest.raises(ValueError, match="over 20 characters"):
        _orso_yaml.load_header(["a: [1,", "2222222222,", "3]"])


def test_orso_flow_nesting_is_capped() -> None:
    _orso_yaml.load_header(["a: " + "[" * 100 + "]" * 100])
    with pytest.raises(ValueError, match="nested too deeply"):
        _orso_yaml.load_header(["a: " + "[" * 101 + "]" * 101])


# --- recipes ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "[" * 200_000 + "]" * 200_000,
        '{"version": ' + "[" * 200_000 + "]" * 200_000 + "}",
    ],
)
def test_a_deeply_nested_recipe_is_a_value_error(text: str) -> None:
    with pytest.raises(ValueError):
        parse_recipe(text)
