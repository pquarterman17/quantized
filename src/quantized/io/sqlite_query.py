"""Read-only SQLite query connector returning the canonical DataStruct."""

from __future__ import annotations

import sqlite3
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct

__all__ = ["query_sqlite"]

_DENIED_ACTIONS = {
    sqlite3.SQLITE_INSERT,
    sqlite3.SQLITE_UPDATE,
    sqlite3.SQLITE_DELETE,
    sqlite3.SQLITE_CREATE_INDEX,
    sqlite3.SQLITE_CREATE_TABLE,
    sqlite3.SQLITE_CREATE_TEMP_INDEX,
    sqlite3.SQLITE_CREATE_TEMP_TABLE,
    sqlite3.SQLITE_CREATE_TEMP_TRIGGER,
    sqlite3.SQLITE_CREATE_TEMP_VIEW,
    sqlite3.SQLITE_CREATE_TRIGGER,
    sqlite3.SQLITE_CREATE_VIEW,
    sqlite3.SQLITE_DROP_INDEX,
    sqlite3.SQLITE_DROP_TABLE,
    sqlite3.SQLITE_DROP_TEMP_INDEX,
    sqlite3.SQLITE_DROP_TEMP_TABLE,
    sqlite3.SQLITE_DROP_TEMP_TRIGGER,
    sqlite3.SQLITE_DROP_TEMP_VIEW,
    sqlite3.SQLITE_DROP_TRIGGER,
    sqlite3.SQLITE_DROP_VIEW,
    sqlite3.SQLITE_ALTER_TABLE,
    sqlite3.SQLITE_ATTACH,
    sqlite3.SQLITE_DETACH,
    sqlite3.SQLITE_TRANSACTION,
}

# `max_rows` bounds only ONE axis of the result. SQLite happily returns up to
# SQLITE_LIMIT_COLUMN (2000 by default) columns, so `SELECT * FROM wide` on a
# wide-and-tall table built a row x column float64 block far past anything the
# row cap implies (2000 x 1e6 = 2e9 cells ~ 16 GB) and then serialized it to
# JSON in one shot. Bound the OTHER axis and the product, the same way the
# frontend's worksheet transforms bound theirs.
_MAX_COLUMNS = 1_000
_MAX_CELLS = 5_000_000
# Rows and cells do not bound bytes (one value can be 1e9 bytes), and neither
# the progress handler nor interrupt() stops a single built-in function
# mid-call. The value limit (SQLITE_LIMIT_LENGTH: one string, blob or row)
# bounds that call. Only a query whose every function runs in linear time gets
# the large one, so instrument databases' big blobs stay readable; any other
# function (`instr`, `replace`, `json_patch`, ... or one added later) gets the
# small one. LIKE and GLOB cost text x pattern, so their pattern is limited
# instead. So does a query reading a table whose functions the authorizer does
# not report: one with a virtual generated column, a virtual table, or a schema
# check pragma. The large one is shared between the result columns.
_MAX_VALUE_BYTES = 64 * 1024 * 1024
_MAX_ROW_BYTES = 256 * 1024 * 1024
_MAX_SEARCHED_VALUE_BYTES = 1 << 20
_MAX_LIKE_PATTERN = 100  # bytes; SQLite's default of 50,000 is minutes per call
_LINEAR_FUNCTIONS = frozenset(
    """count sum avg min max total length octet_length abs round sign coalesce ifnull
    nullif iif if substr substring typeof upper lower hex unhex quote unicode char
    zeroblob concat concat_ws group_concat string_agg likely unlikely likelihood
    date time datetime julianday unixepoch strftime timediff current_date current_time
    current_timestamp row_number rank dense_rank percent_rank cume_dist ntile lag lead
    first_value last_value nth_value like glob json_extract json_array_length json_type
    json_valid -> ->> acos acosh asin asinh atan atan2 atanh ceil
    ceiling cos cosh degrees exp floor ln log log10 log2 mod pi pow power radians sin
    sinh sqrt tan tanh trunc""".split()
)
_MAX_RESULT_TEXT_BYTES = 256 * 1024 * 1024  # text and blob bytes of the whole result
_SCHEMA_CHECKS = frozenset({"pragma_integrity_check", "pragma_quick_check"})


def _numeric(values: list[Any]) -> tuple[np.ndarray, float]:
    out = np.full(len(values), np.nan, dtype=float)
    valid = 0
    for i, value in enumerate(values):
        if value is None:
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            continue
        if np.isfinite(number):
            out[i] = number
            valid += 1
    return out, valid / max(len(values), 1)


def _hides_functions(connection: sqlite3.Connection, table: str) -> bool:
    """Whether reading ``table`` can run functions its query does not name."""
    if table.lower() in _SCHEMA_CHECKS:
        return True
    virtual = connection.execute(
        "select 1 from sqlite_master where type = 'table' and rootpage = 0 "
        "and name = ? collate nocase",
        (table,),
    ).fetchone()
    if virtual:
        return True
    generated = connection.execute(
        "select 1 from pragma_table_xinfo(?) where hidden = 2", (table,)
    ).fetchone()
    return generated is not None


def _text_counter() -> tuple[Callable[[bytes], str], Callable[[int], None]]:
    """``(text_factory, add)`` sharing one byte count over a result: the factory
    already holds each text value's raw bytes, so no string is encoded again."""
    total = 0

    def add(size: int) -> None:
        nonlocal total
        total += size
        if total > _MAX_RESULT_TEXT_BYTES:
            raise ValueError(
                f"query returned more than {_MAX_RESULT_TEXT_BYTES:,} bytes of text; "
                "select fewer rows or columns"
            )

    def decode(raw: bytes) -> str:
        add(len(raw))
        return raw.decode("utf-8", errors="replace")

    return decode, add


def _value_limit(connection: sqlite3.Connection, sql: str) -> int:
    """The value limit for ``sql``, from the functions it names, the tables it
    reads and the number of columns it returns. ``EXPLAIN`` prepares the
    statement without running it: the authorizer sees the functions and tables,
    and each ``ResultRow`` instruction carries the column count."""
    used: set[str] = set()
    tables: set[str] = set()

    def note(action: int, table: str | None, name: str | None, *_: object) -> int:
        if action == sqlite3.SQLITE_FUNCTION and name:
            used.add(name.lower())
        if action == sqlite3.SQLITE_READ and table:
            tables.add(table)
        return sqlite3.SQLITE_DENY if action in _DENIED_ACTIONS else sqlite3.SQLITE_OK

    connection.set_authorizer(note)
    # NOTE(codeql py/sql-injection): the same reviewed query, only prepared.
    program = connection.execute(f"EXPLAIN {sql}").fetchall()
    connection.set_authorizer(None)  # the schema look-ups below are this module's own
    if used - _LINEAR_FUNCTIONS or any(_hides_functions(connection, t) for t in tables):
        return _MAX_SEARCHED_VALUE_BYTES
    # (addr, opcode, p1, p2, ...); with no ResultRow, assume the widest result
    columns = max((row[3] for row in program if row[1] == "ResultRow"), default=_MAX_COLUMNS)
    share = _MAX_ROW_BYTES // max(columns, 1)
    return min(_MAX_VALUE_BYTES, max(_MAX_SEARCHED_VALUE_BYTES, share))


def _too_big(message: str, limit: int) -> str:
    """SQLite's "string or blob too big", with what to do about it."""
    text = (
        f"{message}: a value or row is larger than {limit / (1 << 20):g} MiB, the most "
        "this query can read. Leave the large column out of the query"
    )
    if limit > _MAX_SEARCHED_VALUE_BYTES:
        return f"{text}."
    return (
        f"{text}, or remove instr, replace, json_patch and similar functions: they, computed "
        "columns and tables made with CREATE VIRTUAL TABLE are limited to 1 MiB per value. "
        "'=', substr() or a second query can read a large column."
    )


def query_sqlite(
    path: str | Path,
    query: str,
    *,
    x_column: str | None = None,
    max_rows: int = 100_000,
    timeout_s: float = 5.0,
) -> DataStruct:
    """Run one SELECT/CTE against a local database opened in read-only mode.

    Duplicate column names are made unique. Numeric columns become DataStruct
    channels; nonnumeric columns remain searchable worksheet text metadata.

    "Read-only" means the database's CONTENTS are never modified. It does not
    mean nothing is written next to it: opening a WAL-mode database -- even
    `mode=ro` -- makes SQLite create `-wal`/`-shm` sidecar files it needs for
    reader/writer coordination, and a read-only connection cannot checkpoint
    them away on close. `immutable=1` would suppress that, but it asserts the
    file cannot change while open, which would serve stale data for a database
    another process is actively writing -- a worse failure than a sidecar file.
    """
    db = Path(path).expanduser().resolve()
    if not db.is_file():
        raise ValueError(f"database file not found: {db}")
    sql = query.strip()
    if not sql or sql.split(None, 1)[0].lower() not in {"select", "with"}:
        raise ValueError("only SELECT or WITH queries are allowed")
    if not 1 <= max_rows <= 1_000_000:
        raise ValueError("max_rows must be between 1 and 1,000,000")

    deadline = time.monotonic() + max(0.1, min(timeout_s, 30.0))
    connection = sqlite3.connect(f"{db.as_uri()}?mode=ro", uri=True)
    # Legacy instrument logs carry mis-encoded TEXT. The default strict-UTF-8
    # text factory raises mid-`fetchmany`, failing the WHOLE query (including
    # every valid numeric column) over one bad byte in an unrelated text cell.
    # Every other type path in this module degrades gracefully; match it.
    connection.text_factory = lambda raw: raw.decode("utf-8", errors="replace")
    # The progress handler only runs between instructions; the timer also
    # interrupts SQLite's own long loops.
    timer = threading.Timer(max(0.0, deadline - time.monotonic()), connection.interrupt)
    timer.daemon = True
    limit = _MAX_VALUE_BYTES
    try:
        timer.start()
        limit = _value_limit(connection, sql)
        connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, limit)
        connection.setlimit(sqlite3.SQLITE_LIMIT_LIKE_PATTERN_LENGTH, _MAX_LIKE_PATTERN)
        connection.set_authorizer(
            lambda action, _arg1, _arg2, _db, _trigger: (
                sqlite3.SQLITE_DENY if action in _DENIED_ACTIONS else sqlite3.SQLITE_OK
            )
        )
        connection.set_progress_handler(lambda: int(time.monotonic() > deadline), 1_000)
        # Running the caller's own SQL is what this connector IS -- a
        # "type a SELECT against your own local database" import path -- so the
        # text is a parameter here, not a value interpolated into a statement
        # this module wrote, and there is no parameterized form to switch to.
        # What keeps that safe is enforced above and around this line rather
        # than by escaping: the file has already been confined to the allowed
        # roots by the route (routes/database.py), the connection is opened
        # `mode=ro`, `set_authorizer` DENIES every write, DDL, ATTACH and
        # transaction action, the statement must begin SELECT or WITH,
        # `Connection.execute` refuses more than one statement, and the
        # progress handler bounds runtime. The reader and the data belong to
        # the same local user, so there is no privilege boundary to cross.
        # NOTE(codeql py/sql-injection): reviewed, by design -- SECURITY.md.
        # Counted from here on only: EXPLAIN's rows above are text too.
        connection.text_factory, add_bytes = _text_counter()
        cursor = connection.execute(sql)
        raw_names = [
            str(item[0] or f"Column {i + 1}")
            for i, item in enumerate(cursor.description or [])
        ]
        if not raw_names:
            raise ValueError("query did not return columns")
        if len(raw_names) > _MAX_COLUMNS:
            raise ValueError(
                f"query returned {len(raw_names)} columns; select at most "
                f"{_MAX_COLUMNS} (narrow the column list)"
            )
        names: list[str] = []
        counts: dict[str, int] = {}
        for name in raw_names:
            counts[name] = counts.get(name, 0) + 1
            names.append(name if counts[name] == 1 else f"{name} ({counts[name]})")
        # Clamp the row cap so rows x columns stays inside the cell budget. This
        # TRUNCATES rather than refusing (reported via `truncated` below), so a
        # wide table still imports its leading rows instead of failing outright.
        row_cap = min(max_rows, max(1, _MAX_CELLS // len(names)))
        rows: list[tuple[Any, ...]] = []
        while len(rows) <= row_cap and (row := cursor.fetchone()) is not None:
            for v in row:
                if type(v) is bytes:
                    add_bytes(len(v))
            rows.append(row)
        truncated = len(rows) > row_cap
        rows = rows[:row_cap]
    except sqlite3.Error as exc:
        message = "query timed out" if "interrupted" in str(exc).lower() else str(exc)
        if "pattern too complex" in message:
            message = f"a LIKE or GLOB pattern may be at most {_MAX_LIKE_PATTERN} bytes long"
        if "too big" in message:
            message = _too_big(message, limit)
        raise ValueError(f"SQLite query failed: {message}") from exc
    finally:
        timer.cancel()
        if timer.ident is not None:
            timer.join()  # never interrupt() a closed connection
        connection.close()

    columns = [[row[i] for row in rows] for i in range(len(names))]
    numeric = [_numeric(values) for values in columns]
    x_index = names.index(x_column) if x_column in names else -1
    if x_column and x_index < 0:
        raise ValueError(f"X column not found: {x_column}")
    if x_index >= 0 and numeric[x_index][1] < 0.8:
        raise ValueError("the selected X column is not at least 80% numeric")
    value_indices = [
        i for i, (_array, ratio) in enumerate(numeric) if i != x_index and ratio >= 0.1
    ]
    if not value_indices:
        raise ValueError("query returned no numeric value columns")
    time_values = numeric[x_index][0] if x_index >= 0 else np.arange(1, len(rows) + 1, dtype=float)
    values = np.column_stack([numeric[i][0] for i in value_indices])
    text_columns = {
        names[i]: ["" if value is None else str(value) for value in columns[i]]
        for i, (_array, ratio) in enumerate(numeric)
        if i != x_index and ratio < 0.1
    }
    metadata: dict[str, Any] = {
        "source": str(db),
        "parser_name": "sqlite_query",
        "x_column_name": names[x_index] if x_index >= 0 else "Row",
        "query": sql,
        "query_truncated": truncated,
    }
    if text_columns:
        metadata["text_columns"] = text_columns
    return DataStruct.create(
        time_values,
        values,
        labels=[names[i] for i in value_indices],
        units=[""] * len(value_indices),
        metadata=metadata,
    )
