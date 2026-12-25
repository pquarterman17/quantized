"""Regressions for the review of the audit-3 input limits: each limit holds for
the input shape it was missing, and ordinary files just inside it still work."""

from __future__ import annotations

import re
import sqlite3
import struct
import time
import zipfile
from pathlib import Path

import numpy as np
import openpyxl
import pytest

from quantized.calc import bin_rule_limit, statplots
from quantized.calc.bin_rule_limit import DRAWN_MAX_BINS
from quantized.calc.render_lock import acquire_render_lock
from quantized.io import (
    _delimiter_vote,
    _quoted_numbers,
    _sims_grid,
    _text_lines,
    excel,
    origin_graph,
    sqlite_query,
    wsxm_curves,
)
from quantized.io._hdf5_walk import Budget
from quantized.io.netcdf import import_netcdf
from quantized.io.sqlite_query import query_sqlite

# ── NetCDF-3 ─────────────────────────────────────────────────────────────────


def _name(text: str) -> bytes:
    raw = text.encode()
    return struct.pack(">i", len(raw)) + raw + b"\0" * (-len(raw) % 4)


def _classic(path: Path, dim: int, nc_type: int, records: int = 0) -> Path:
    """A classic file with one dimension and three variables over it."""
    out = b"CDF\x01" + struct.pack(">iii", records, 10, 1) + _name("d") + struct.pack(">i", dim)
    out += b"\0" * 8 + struct.pack(">ii", 11, 3)
    for i in range(3):
        out += _name(f"v{i}") + struct.pack(">ii", 1, 0) + b"\0" * 8
        out += struct.pack(">iii", nc_type, 8, 0)
    path.write_bytes(out + b"\0" * 8192)
    return path


@pytest.mark.parametrize(("dim", "records"), [(-1, 0), (-8, 0), (0, -1)])
def test_classic_negative_size_is_refused(tmp_path: Path, dim: int, records: int) -> None:
    with pytest.raises(ValueError, match="negative"):
        import_netcdf(_classic(tmp_path / "a.nc", dim, 1, records))


def _records(path: Path, n: int) -> Path:
    from scipy.io import netcdf_file

    with netcdf_file(path, "w") as f:
        f.createDimension("time", None)
        for i in range(4):
            f.createVariable(f"v{i}", "f4", ("time",))[:] = np.arange(n, dtype="f4")
    return path


def test_classic_data_stored_once_is_read_past_the_element_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("quantized.io._hdf5_walk.Budget", lambda: Budget(elements=100))
    assert import_netcdf(_records(tmp_path / "a.nc", 1000)).values.shape == (1000, 3)


@pytest.mark.parametrize(("budget", "ok"), [(3000, True), (2999, False)])
def test_classic_repeated_reads_keep_the_element_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, budget: int, ok: bool
) -> None:
    path = _classic(tmp_path / "a.nc", 1000, 6)  # 3 x 1000 doubles over the same 8 KiB
    monkeypatch.setattr("quantized.io._hdf5_walk.Budget", lambda: Budget(elements=budget))
    if ok:
        assert import_netcdf(path).time.size == 1000
    else:
        with pytest.raises(ValueError, match="read budget"):
            import_netcdf(path)


# ── Excel ────────────────────────────────────────────────────────────────────


def test_override_in_another_namespace_counts(tmp_path: Path) -> None:
    book = openpyxl.Workbook()
    book.active.append([1, 2])
    book.save(tmp_path / "plain.xlsx")
    extra = (
        b'<Override xmlns="urn:x" PartName="/xl/worksheets/sheet1.xml" ContentType="'
        b'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
    )
    with (
        zipfile.ZipFile(tmp_path / "plain.xlsx") as src,
        zipfile.ZipFile(tmp_path / "two.xlsx", "w") as dst,
    ):
        assert excel._worksheet_parts(src) == {"xl/worksheets/sheet1.xml"}
        for name in src.namelist():
            data = src.read(name)
            if name == "[Content_Types].xml":
                data = data.replace(b"</Types>", extra + b"</Types>")
            dst.writestr(name, data)
    with zipfile.ZipFile(tmp_path / "two.xlsx") as zf:
        assert excel._worksheet_parts(zf) == set()


# ── SQLite ───────────────────────────────────────────────────────────────────


def _db(path: Path, script: str, size: int) -> Path:
    with sqlite3.connect(path) as con:
        con.executescript(script)
        con.execute("insert into t(n, s) values (1, printf('%.*c', ?, 'x'))", (size,))
    return path


@pytest.mark.parametrize(
    ("script", "query"),
    [
        (
            "create table t(n, s, g as (instr(s, 'y')) virtual);",
            "select n, g from t",
        ),
        (
            "create table t(n, s, g as (instr(s, 'y')) virtual);"
            "create view v as select * from t;",
            "select n, g from v",
        ),
        (
            "create table t(n, s); create index i on t(instr(s, 'y'));",
            "select n from t, pragma_integrity_check",
        ),
    ],
)
def test_functions_the_schema_hides_keep_the_small_value_limit(
    tmp_path: Path, script: str, query: str
) -> None:
    size = sqlite_query._MAX_SEARCHED_VALUE_BYTES
    query_sqlite(_db(tmp_path / "under.db", script, size - 100), query)
    with pytest.raises(ValueError, match="too big.*computed columns"):
        query_sqlite(_db(tmp_path / "over.db", script, size + 1), query)


@pytest.mark.parametrize("script", ["create table t(n, s, g as (n + 1) stored);",
                                    "create table t(n, s);"])
def test_tables_without_hidden_functions_keep_the_large_limit(
    tmp_path: Path, script: str
) -> None:
    db = _db(tmp_path / "a.db", script, 2 << 20)
    assert query_sqlite(db, "select n, s from t").values.shape[0] == 1


def test_text_heavy_results_past_64_mib_import(tmp_path: Path) -> None:
    db = _db(tmp_path / "a.db", "create table t(n, s);", 1)
    query = (
        "with recursive r(i) as (select 1 union all select i + 1 from r where i < 70) "
        "select i, zeroblob(1048576) as b from r"
    )
    assert query_sqlite(db, query).values.shape[0] == 70


# ── Regular expressions over file and request text ───────────────────────────


def test_quoted_number_pattern_matches_what_the_old_one_did() -> None:
    old = re.compile(
        r"^[(]?[$€£¥]?[+-]?[$€£¥]?[\d.]*\d[\d.]*(?:,[\d.]+)+(?:[eE][+-]?\d+)?\)?$"
    )
    atoms = ["1", "0", ".", ",", "(", ")", "$", "-", "e", "+", "x", " ", "\n", "١"]
    rng = np.random.default_rng(0)
    cases = ["".join(rng.choice(atoms, size=rng.integers(1, 10))) for _ in range(60_000)]
    cases += ["1,5", "($1,234.5e+3)", ".1,.", "..,1", "1.,2\n"]
    new = _quoted_numbers._COMMA_NUMBERISH_RE
    assert [bool(new.match(c)) for c in cases] == [bool(old.match(c)) for c in cases]
    assert sum(bool(old.match(c)) for c in cases) > 100


def test_patterns_stay_linear_on_long_runs() -> None:
    n = 100_000
    start = time.perf_counter()
    _quoted_numbers._COMMA_NUMBERISH_RE.match("1" * n + "x")
    origin_graph.escape_lt("%" * n)
    _sims_grid._AXIS_WORD_RE.search(" " * n + "x")
    _sims_grid._UNNAMED_RE.match(" " * n + "x")
    wsxm_curves._AXIS_TAG.sub("", " " * n + "x")
    _text_lines._RULE_RE.match(" " * n + "|x")
    _text_lines._RULE_RE.match("--" + " " * n + "x")
    _delimiter_vote.is_data_heading("[" + " " * n + "x]")
    # Quadratic matching takes minutes at this length; linear takes milliseconds.
    assert time.perf_counter() - start < 10


# ── Histogram rules ──────────────────────────────────────────────────────────

_OUTLIER = [float(i % 7) for i in range(5000)] + [1e9]


@pytest.mark.parametrize("log", [False, True])
def test_an_automatic_rule_is_clamped_not_refused(log: bool) -> None:
    data = [v + 1 for v in _OUTLIER[:-1]] + [1e150]
    for bins in ("fd", "scott", "auto"):
        one = statplots.histogram(data, bins=bins, log=log)
        many = statplots.histogram_multi([data], bins=bins, log=log)
        assert one["n_bins"] <= DRAWN_MAX_BINS
        assert many["n_bins"] == one["n_bins"]
    with acquire_render_lock():
        assert statplots.histogram(_OUTLIER, bins="fd")["n_bins"] == DRAWN_MAX_BINS


@pytest.mark.parametrize(
    ("count", "want"), [(DRAWN_MAX_BINS, "fd"), (DRAWN_MAX_BINS + 1, DRAWN_MAX_BINS)]
)
def test_rule_clamp_boundary(
    monkeypatch: pytest.MonkeyPatch, count: int, want: str | int
) -> None:
    monkeypatch.setattr(bin_rule_limit, "rule_bin_count", lambda _v, _b: count)
    assert bin_rule_limit.limit_bins(np.arange(4.0), "fd") == want


def test_a_typed_bin_count_is_still_refused_in_a_figure() -> None:
    with acquire_render_lock():
        assert statplots.histogram(_OUTLIER, bins=DRAWN_MAX_BINS)["n_bins"] == DRAWN_MAX_BINS
        with pytest.raises(ValueError, match="too large"):
            statplots.histogram(_OUTLIER, bins=DRAWN_MAX_BINS + 1)
