from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from quantized.io import sqlite_query
from quantized.io.sqlite_query import query_sqlite


@pytest.fixture
def database(tmp_path: Path) -> Path:
    path = tmp_path / "measurements.sqlite"
    connection = sqlite3.connect(path)
    connection.executescript(
        """
        CREATE TABLE measurement (sample TEXT, field REAL, moment REAL);
        INSERT INTO measurement VALUES
          ('A', 0, 1.5), ('A', 10, 2.5), ('B', 20, 3.5);
        """
    )
    connection.close()
    return path


def _empty_db(tmp_path: Path) -> Path:
    path = tmp_path / "empty.sqlite"
    sqlite3.connect(path).close()
    return path


def test_query_sqlite_returns_canonical_data_and_text_metadata(database: Path) -> None:
    ds = query_sqlite(database, "SELECT sample, field, moment FROM measurement", x_column="field")
    assert ds.time.tolist() == [0, 10, 20]
    assert ds.labels == ("moment",)
    np.testing.assert_allclose(ds.values[:, 0], [1.5, 2.5, 3.5])
    assert ds.metadata["text_columns"] == {"sample": ["A", "A", "B"]}
    assert ds.metadata["query_truncated"] is False


def test_query_sqlite_is_row_bounded(database: Path) -> None:
    ds = query_sqlite(database, "SELECT field, moment FROM measurement", max_rows=2)
    assert ds.n_points == 2
    assert ds.metadata["query_truncated"] is True


@pytest.mark.parametrize(
    "query",
    ["DELETE FROM measurement", "UPDATE measurement SET moment=0", "CREATE TABLE bad (x INT)"],
)
def test_query_sqlite_rejects_non_select_statements(database: Path, query: str) -> None:
    with pytest.raises(ValueError, match="only SELECT or WITH"):
        query_sqlite(database, query)


@pytest.mark.parametrize(
    "query",
    [
        # SQLite's grammar lets a WITH clause PREFIX a DML statement, so these
        # pass the first-token "select or with" gate as valid SQL. The gate is
        # therefore decorative; the AUTHORIZER is the real enforcement. Earlier
        # this test used `WITH x AS (DELETE ...)` which is a syntax ERROR — it
        # passed because ANY sqlite3.Error matched, so it never actually
        # exercised a valid write bypass. These are the real thing.
        "WITH z(n) AS (SELECT 1) DELETE FROM measurement",
        "WITH z(n) AS (SELECT 1) UPDATE measurement SET moment = 0",
        "WITH z(n) AS (SELECT 99) INSERT INTO measurement(sample, field, moment)"
        " SELECT 'z', n, n FROM z",
    ],
)
def test_query_sqlite_authorizer_blocks_with_prefixed_write(database: Path, query: str) -> None:
    with pytest.raises(ValueError, match="SQLite query failed"):
        query_sqlite(database, query)
    # And the row count is unchanged — the write really did not land.
    check = sqlite3.connect(database)
    try:
        assert check.execute("SELECT count(*) FROM measurement").fetchone()[0] == 3
    finally:
        check.close()


def test_query_sqlite_degrades_non_utf8_text_instead_of_failing(tmp_path: Path) -> None:
    """One mis-encoded TEXT byte must not fail the whole query.

    The default strict-UTF-8 text factory raises inside `fetchmany`, so a
    single legacy/corrupted text cell took down every valid NUMERIC column in
    the same result set. Legacy instrument logs really do carry these.
    """
    path = tmp_path / "legacy.sqlite"
    connection = sqlite3.connect(path)
    try:
        connection.executescript("CREATE TABLE t (note TEXT, value REAL);")
        # x'fffe' is not valid UTF-8.
        connection.execute("INSERT INTO t VALUES (CAST(x'fffe' AS TEXT), 1.5)")
        connection.execute("INSERT INTO t VALUES ('ok', 2.5)")
        connection.commit()
    finally:
        connection.close()

    out = query_sqlite(path, "SELECT note, value FROM t")
    # The numeric column survived intact — that is the point of the fix.
    assert np.allclose(out.values[:, 0], [1.5, 2.5])


def test_query_sqlite_rejects_an_absurd_column_count(tmp_path: Path) -> None:
    """`max_rows` bounds one axis only; a very wide SELECT bounded nothing."""
    path = tmp_path / "wide.sqlite"
    connection = sqlite3.connect(path)
    try:
        connection.execute("CREATE TABLE t (v REAL)")
        connection.execute("INSERT INTO t VALUES (1.0)")
        connection.commit()
    finally:
        connection.close()

    columns = ", ".join(f"v AS c{i}" for i in range(1_001))
    with pytest.raises(ValueError, match="columns"):
        query_sqlite(path, f"SELECT {columns} FROM t")


def test_query_sqlite_clamps_rows_to_the_cell_budget(tmp_path: Path) -> None:
    """Wide-and-tall stays inside the budget by TRUNCATING, not refusing."""
    path = tmp_path / "budget.sqlite"
    connection = sqlite3.connect(path)
    try:
        connection.execute("CREATE TABLE t (v REAL)")
        connection.executemany("INSERT INTO t VALUES (?)", [(float(i),) for i in range(400)])
        connection.commit()
    finally:
        connection.close()

    # 500 columns => the 5M-cell budget allows 10,000 rows, so a 400-row table
    # is untouched; the clamp must not fire on ordinary data.
    columns = ", ".join(f"v AS c{i}" for i in range(500))
    out = query_sqlite(path, f"SELECT {columns} FROM t", max_rows=1_000_000)
    assert out.values.shape[0] == 400
    assert out.metadata["query_truncated"] is False


def test_one_value_is_bounded_in_bytes(tmp_path: Path) -> None:
    db = _empty_db(tmp_path)
    limit = sqlite_query._MAX_VALUE_BYTES
    under = query_sqlite(db, f"select 1 as a, length(zeroblob({limit})) as b")
    assert under.values[0, -1] == limit
    with pytest.raises(ValueError, match="too big"):
        query_sqlite(db, f"select 1 as a, length(zeroblob({limit + 1})) as b")


def test_total_text_bytes_are_bounded(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sqlite_query, "_MAX_RESULT_TEXT_BYTES", 1000)
    db = _empty_db(tmp_path)
    rows = "with recursive n(i) as (select 1 union all select i + 1 from n where i < {}) "
    select = "select i, printf('%.*c', 100, 'x') as t from n"
    assert query_sqlite(db, rows.format(10) + select).values.shape[0] == 10
    with pytest.raises(ValueError, match="bytes of text"):
        query_sqlite(db, rows.format(11) + select)


def test_the_deadline_also_interrupts_from_a_timer(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A clock that never advances disables the progress handler's check, so
    # only the timer can end this query.
    monkeypatch.setattr(sqlite_query, "time", SimpleNamespace(monotonic=lambda: 0.0))
    endless = (
        "with recursive n(i) as (select 1 union all select i + 1 from n where i < 3e7) "
        "select sum(i) from n"
    )
    with pytest.raises(ValueError, match="timed out"):
        query_sqlite(_empty_db(tmp_path), endless, timeout_s=0.1)


def test_large_blob_column_does_not_block_import(tmp_path: Path) -> None:
    db = tmp_path / "scans.db"
    with sqlite3.connect(db) as con:
        con.execute("create table scans (temp real, image blob)")
        con.executemany("insert into scans values (?, ?)", [(1.0, b"x" * (2 << 20))] * 3)
    assert query_sqlite(db, "select * from scans order by temp").values.shape[0] == 3


@pytest.mark.parametrize("call", ["instr(b, 'y')", "replace(b, 'x', 'y')"])
def test_searching_functions_keep_the_small_value_limit(tmp_path: Path, call: str) -> None:
    # A stored value: older SQLite versions answer an over-long printf with NULL, not an error.
    db = tmp_path / "long.db"
    value = "x" * (sqlite_query._MAX_SEARCHED_VALUE_BYTES + 1)
    with sqlite3.connect(db) as con:
        con.execute("create table t (b text)")
        con.execute("insert into t values (?)", (value,))
    with pytest.raises(ValueError, match="too big"):
        query_sqlite(db, f"select 1 as a, {call} as c from t")


@pytest.mark.parametrize(
    "column",
    ["json_extract(spectrum, '$.T')", "spectrum ->> '$.T'", "json_array_length(spectrum, '$.y')"],
)
def test_a_json_column_past_1_mib_is_readable(tmp_path: Path, column: str) -> None:
    db = tmp_path / "runs.db"
    document = json.dumps({"T": 4.5, "y": [1.234567] * 130_000})
    assert len(document) > 1 << 20
    with sqlite3.connect(db) as con:
        con.execute("create table runs (id integer, spectrum text)")
        con.execute("insert into runs values (1, ?)", (document,))
    out = query_sqlite(db, f"select id, {column} from runs")
    assert out.values[0, -1] == (130_000 if "length" in column else 4.5)


@pytest.mark.parametrize("where", ["name like 'film%'", "name glob 'film*'"])
def test_a_large_blob_beside_a_pattern_filter_is_readable(tmp_path: Path, where: str) -> None:
    db = tmp_path / "scans.db"
    with sqlite3.connect(db) as con:
        con.execute("create table runs (name text, T real, raw blob)")
        con.execute("insert into runs values ('film A', 4.5, ?)", (b"x" * (3 << 19),))
    out = query_sqlite(db, f"select T, raw from runs where {where}")
    assert out.values[0, 0] == 4.5


def test_a_long_pattern_is_refused_in_plain_words(tmp_path: Path) -> None:
    query = f"select 1 as a, 'x' like '{'%x' * 51}' as b"
    with pytest.raises(ValueError, match="at most 100 bytes"):
        query_sqlite(_empty_db(tmp_path), query)


def test_text_and_blob_bytes_share_the_result_budget(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Bytes as stored: a two-byte character counts twice, and blobs count too."""
    monkeypatch.setattr(sqlite_query, "_MAX_RESULT_TEXT_BYTES", 1000)
    db = _empty_db(tmp_path)
    query = (
        "select 1 as a, replace(printf('%.*c', {}, 'x'), 'x', '\u00e9') as t, zeroblob(500) as b"
    )
    assert query_sqlite(db, query.format(250)).values.shape[0] == 1
    with pytest.raises(ValueError, match="^query returned more than 1,000 bytes of text"):
        query_sqlite(db, query.format(251))


def test_result_text_is_counted_from_the_stored_bytes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """600 bytes that are not UTF-8 are 600 bytes, not the 1800 of their
    replacement characters encoded again (which cost a second pass per value)."""
    monkeypatch.setattr(sqlite_query, "_MAX_RESULT_TEXT_BYTES", 1000)
    query = "select 1 as a, cast(unhex(printf('%.*c', 1200, 'F')) as text) as t"
    assert query_sqlite(_empty_db(tmp_path), query).values.shape[0] == 1
