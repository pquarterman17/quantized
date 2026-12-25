"""The import, query and render limits hold for every shape of input they name."""

from __future__ import annotations

import re
import sqlite3
import struct
import time
import zipfile
import zlib
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.io import _mat5_bounded, _orso_yaml, emsa, nanonis_3ds, refl1d
from quantized.io._hdf5_walk import Budget
from quantized.io.excel import import_excel
from quantized.io.netcdf import MAX_DATASETS, import_netcdf
from quantized.io.sqlite_query import _value_limit, query_sqlite


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app())


# ── SQLite value limit ───────────────────────────────────────────────────────


@pytest.fixture
def database(tmp_path: Path) -> Path:
    path = tmp_path / "log.sqlite"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE t (x REAL, note TEXT)")
        db.executemany("INSERT INTO t VALUES (?, ?)", [(1.0, "a"), (2.0, "b")])
    return path


def _limit(database: Path, sql: str) -> int:
    connection = sqlite3.connect(database)
    try:
        return _value_limit(connection, sql)
    finally:
        connection.close()


@pytest.mark.parametrize(
    "call",
    ["json_patch(note, note)", "instr(note, 'a')", "replace(note, 'a', 'b')",
     "printf('%s', note)"],
)
def test_a_function_not_known_linear_gets_the_small_limit(database: Path, call: str) -> None:
    assert _limit(database, f"SELECT {call} FROM t") == 1 << 20


def test_linear_functions_keep_the_large_limit(database: Path) -> None:
    sql = (
        "SELECT count(*), sum(x), avg(x), round(max(x), 2), coalesce(upper(note), ''),"
        " substr(note, 1, 2), length(note), strftime('%s', 'now'), date('now') FROM t"
    )
    assert _limit(database, sql) == (256 << 20) // 9


@pytest.mark.parametrize(
    "call",
    ["json_extract(note, '$')", "note -> '$'", "note ->> '$'", "json_array_length(note)",
     "json_type(note)", "json_valid(note)", "note LIKE 'a%'", "note GLOB 'a*'"],
)
def test_linear_json_and_pattern_functions_keep_the_large_limit(
    database: Path, call: str
) -> None:
    assert _limit(database, f"SELECT {call} FROM t") == 64 << 20


@pytest.mark.parametrize(
    ("columns", "limit"), [(1, 64 << 20), (4, 64 << 20), (16, 16 << 20), (500, 1 << 20)]
)
def test_the_large_limit_is_shared_between_columns(
    database: Path, columns: int, limit: int
) -> None:
    names = ", ".join(f"x AS c{i}" for i in range(columns))
    assert _limit(database, f"SELECT {names} FROM t") == limit
    sql = f"WITH w AS (SELECT {names} FROM t ORDER BY 1) SELECT * FROM w UNION SELECT * FROM w"
    assert _limit(database, sql) == limit
    assert query_sqlite(database, sql).values.shape[0] == 2


# ── NetCDF ───────────────────────────────────────────────────────────────────


def test_variable_length_datasets_are_not_read(tmp_path: Path) -> None:
    h5py = pytest.importorskip("h5py")
    path = tmp_path / "v.nc"
    text = h5py.string_dtype()
    with h5py.File(path, "w") as h:
        h["x"] = np.arange(5.0)
        h["y"] = np.arange(5.0) * 2
        h["names"] = np.array(["a", "b", "c", "d", "e"], dtype=object)
        # never written: every element would be read as the fill value
        h.create_dataset("huge", shape=(1 << 25,), dtype=text, chunks=(1024,),
                         fillvalue="z" * 1000)
        compound = np.dtype([("n", "i4"), ("s", text)])
        h.create_dataset("table", shape=(1 << 25,), dtype=compound, chunks=(1024,))
    started = time.monotonic()
    ds = import_netcdf(path)
    assert time.monotonic() - started < 5.0
    assert ds.labels == ("Y",) and ds.values.shape == (5, 1)


def _classic(path: Path, variables: int, points: int) -> None:
    """A classic file whose ``variables`` all name the same ``points`` doubles."""
    def name(text: str) -> bytes:
        raw = text.encode()
        return struct.pack(">i", len(raw)) + raw + b"\0" * (-len(raw) % 4)

    head = b"CDF\x01" + struct.pack(">i", 0)
    head += struct.pack(">ii", 10, 1) + name("n") + struct.pack(">i", points)
    head += bytes(8) + struct.pack(">ii", 11, variables)
    entries = [
        name(f"v{i}") + struct.pack(">ii", 1, 0) + bytes(8) + struct.pack(">ii", 6, 8 * points)
        for i in range(variables)
    ]
    begin = len(head) + sum(len(e) + 4 for e in entries)
    body = b"".join(e + struct.pack(">i", begin) for e in entries)
    path.write_bytes(head + body + np.arange(points, dtype=">f8").tobytes())


def test_classic_files_share_one_read_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "c.nc"
    _classic(path, 3, 1000)
    assert import_netcdf(path).values.shape == (1000, 2)
    _classic(path, 100, 1000)
    small = Budget(elements=50_000)
    monkeypatch.setattr("quantized.io._hdf5_walk.Budget", lambda: small)
    with pytest.raises(ValueError, match="read budget"):
        import_netcdf(path)


def test_classic_files_have_a_variable_count_limit(tmp_path: Path) -> None:
    path = tmp_path / "c.nc"
    _classic(path, MAX_DATASETS + 1, 2)
    with pytest.raises(ValueError, match="variables"):
        import_netcdf(path)


# ── MATLAB v5 ────────────────────────────────────────────────────────────────


def _element(kind: int, data: bytes) -> bytes:
    return struct.pack("<II", kind, len(data)) + data + bytes(-len(data) % 8)


def _array(cls: int, dims: tuple[int, int], name: bytes, rest: bytes) -> bytes:
    body = _element(6, struct.pack("<II", cls, 0)) + _element(5, struct.pack("<ii", *dims))
    return _element(14, body + _element(1, name) + rest)


def _held(member: bytes) -> bytes:
    """``member`` inside a 1 x 1 struct, which the importer loads (so it is walked)."""
    fields = _element(5, struct.pack("<i", 32)) + _element(1, b"f".ljust(32, b"\0"))
    return _array(2, (1, 1), b"h", fields + member)


def _mat(tmp_path: Path, *arrays: bytes) -> tuple[int, list[str]]:
    path = tmp_path / "m.mat"
    header = b"MATLAB 5.0".ljust(124, b" ") + struct.pack("<H", 0x0100) + b"IM"
    packed = [struct.pack("<II", 15, len(z)) + z for z in map(zlib.compress, arrays)]
    path.write_bytes(header + b"".join(packed))
    stream, notes = _mat5_bounded.bounded_mat5(path, Budget())
    return len(stream.getvalue()) - 128, notes


def test_fieldless_struct_entries_are_not_covered_by_the_name(tmp_path: Path) -> None:
    fields = _element(5, struct.pack("<i", 32)) + _element(1, b"")
    n = (1 << 20) + 200_000  # past the spare allowance alone, within it plus the name
    kept, notes = _mat(tmp_path, _held(_array(2, (1, n), b"s" * 400_000, fields)))
    assert kept == 0 and "entries" in notes[0]


def test_cell_and_struct_entries_are_capped_per_file(tmp_path: Path) -> None:
    empty = struct.pack("<II", 14, 0)
    n = 1_200_000
    cell = _held(_array(1, (1, n), b"c", empty * n))
    kept, notes = _mat(tmp_path, cell, cell)
    assert kept == len(cell)
    assert len(notes) == 1 and "cell and struct" in notes[0]


# ── Excel ────────────────────────────────────────────────────────────────────


def _retyped_workbook(tmp_path: Path, rel_type: str) -> Path:
    """A workbook whose second sheet's worksheet-typed part is referenced as ``rel_type``."""
    import openpyxl

    book = openpyxl.Workbook()
    book.active.append([1.0, 2.0])
    other = book.create_sheet("other")
    for i in range(3000):
        other.append([i, i])
    plain = tmp_path / "plain.xlsx"
    book.save(plain)
    out = tmp_path / f"{rel_type}.xlsx"
    with zipfile.ZipFile(plain) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = src.read(info)
            if info.filename == "xl/_rels/workbook.xml.rels":
                data = re.sub(
                    rb"<Relationship [^>]*sheet2\.xml[^>]*>",
                    lambda m: m.group(0).replace(
                        b"relationships/worksheet", f"relationships/{rel_type}".encode()
                    ),
                    data,
                )
            dst.writestr(info.filename, data)
    return out


@pytest.mark.parametrize("rel_type", ["chartsheet", "externalLink"])
def test_a_part_read_whole_is_size_checked(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, rel_type: str
) -> None:
    path = _retyped_workbook(tmp_path, rel_type)
    with zipfile.ZipFile(path) as zf:
        size = zf.getinfo("xl/worksheets/sheet2.xml").file_size
    monkeypatch.setattr("quantized.io.excel.MAX_PART_BYTES", size - 1)
    with pytest.raises(ValueError, match="sheet2"):
        import_excel(path)


def test_an_ordinary_large_worksheet_is_still_streamed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = _retyped_workbook(tmp_path, "worksheet")
    with zipfile.ZipFile(path) as zf:
        size = zf.getinfo("xl/worksheets/sheet2.xml").file_size
        others = max(
            i.file_size for i in zf.infolist() if not i.filename.startswith("xl/worksheets/")
        )
    assert size > others
    monkeypatch.setattr("quantized.io.excel.MAX_PART_BYTES", others)
    assert import_excel(path).values.size


# ── figure size, histogram bins, RSM bins ────────────────────────────────────


@pytest.mark.parametrize(
    ("url", "body"),
    [
        ("/api/export/figure", {"dataset": {"time": [1, 2], "values": [[1], [2]],
                                            "labels": ["a"], "units": [""]}, "fmt": "svg"}),
        (
            "/api/export/splom-figure",
            {"labels": ["a", "b"], "columns": [[1, 2], [2, 1]], "fmt": "svg"},
        ),
    ],
)
def test_figure_size_is_bounded(client: TestClient, url: str, body: dict) -> None:
    for side in ("width_in", "height_in"):
        response = client.post(url, json={**body, side: 101})
        assert response.status_code == 422 and side in response.text


def test_every_requested_figure_side_has_an_upper_bound() -> None:
    schemas = create_app().openapi()["components"]["schemas"]
    open_ended = [
        f"{model}.{field}"
        for model, schema in schemas.items()
        for field, spec in schema.get("properties", {}).items()
        if field in ("width_in", "height_in") and "maximum" not in str(spec)
    ]
    assert open_ended == []


_OUTLIER = [*np.linspace(0.0, 1.0, 1000).tolist(), 1e9]


@pytest.mark.parametrize("rule", ["fd", "scott"])
def test_a_named_bin_rule_is_capped(client: TestClient, rule: str) -> None:
    computed = client.post("/api/statplots/histogram", json={"data": _OUTLIER, "bins": rule})
    assert computed.status_code == 200 and computed.json()["n_bins"] <= 10_000
    drawn = client.post(
        "/api/export/statplot-figure",
        json={"data": [[*_OUTLIER[:-1], 5000.0 if rule == "fd" else 1.0]], "kind": "histogram",
              "bins": rule, "fmt": "svg"},
    )
    assert drawn.status_code == 200


def test_matrix_figures_clamp_a_runaway_rule(client: TestClient) -> None:
    body = {"labels": ["a", "b"], "columns": [_OUTLIER, _OUTLIER], "bins": "fd", "fmt": "svg"}
    assert client.post("/api/export/splom-figure", json=body).status_code == 200


@pytest.mark.parametrize("route", ["sector", "chi-profile", "box"])
def test_rsm_bin_count_is_bounded(client: TestClient, route: str) -> None:
    response = client.post(f"/api/rsm/{route}", json={"n_bins": 1_000_001})
    assert response.status_code == 422
    assert "n_bins" in [error["loc"][-1] for error in response.json()["detail"]]


# ── linear-time header patterns ──────────────────────────────────────────────

_OLD = {
    "float": r"^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$",
    "orso_key": r"^([^\s'\"{\[#-][^#]*?|-[^\s][^#]*?)\s*:(?:\s+(.*))?$",
    "emsa_key": r"^#(#?[^:]*?)\s*(?:-\s*([A-Za-z%]+)\s*)?:\s*(.*)$",
    "emsa_unit": r"^(.*?)\s*\(([^()]+)\)$",
    "3ds_unit": r"^(.*?)\s*\(([^()]*)\)$",
}
_NEW = {
    "float": _orso_yaml._FLOAT_RE, "orso_key": _orso_yaml._KEY_RE, "emsa_key": emsa._KEY,
    "emsa_unit": emsa._UNIT_IN_NAME, "3ds_unit": nanonis_3ds._NAMED_UNIT,
}


def _random_lines(alphabet: str, count: int = 20_000) -> list[str]:
    rng = np.random.default_rng(7)
    chars = list(alphabet)
    return ["".join(rng.choice(chars, size=rng.integers(0, 12))) for _ in range(count)]


@pytest.mark.parametrize("name", list(_OLD))
def test_linear_patterns_match_as_before(name: str) -> None:
    old, new = re.compile(_OLD[name]), _NEW[name]
    alphabet = "1.+-eE x" if name == "float" else "a b\t-:#()%'{1"
    heads = ["", "#"] if name == "emsa_key" else [""]
    for line in _random_lines(alphabet):
        for head in heads:
            text = head + line
            if name != "float":
                text = text.strip()  # every caller strips first
            a, b = old.match(text), new.match(text)
            assert (a and a.groups()) == (b and b.groups()), repr(text)


def test_refl1d_tokens_and_units_match_as_before() -> None:
    unit_re = re.compile(r"^(.+?)\s*\(([^)]+)\)$")
    for line in _random_lines("a b\t()1"):
        assert refl1d._tokens(line) == refl1d._TOKEN_RE.findall(line), repr(line)
        token = line.strip()
        match = unit_re.match(token)
        expected = (match[1].strip(), match[2].strip()) if match else (token, "")
        assert refl1d._split_unit(token) == expected, repr(token)


def test_long_header_lines_are_read_in_linear_time() -> None:
    n = 200_000
    spaces, digits = "a" + " " * n + "b", "1" * n + "x"
    started = time.monotonic()
    assert not _orso_yaml._FLOAT_RE.match(digits)
    assert not _orso_yaml._KEY_RE.match(spaces)
    assert not emsa._KEY.match("#" + spaces)
    assert not emsa._UNIT_IN_NAME.match(spaces)
    assert not nanonis_3ds._NAMED_UNIT.match(spaces)
    assert refl1d._split_unit("a" + "(" * n + ")") == ("a", "(" * (n - 1))
    assert len(refl1d._tokens("a (" * n)) == n + 1
    assert time.monotonic() - started < 5.0
