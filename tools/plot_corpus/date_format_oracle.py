"""Open our ``.opj`` Date and Time columns in Origin and read what it shows (wave 26, F-810).

Origin 2026b cannot SAVE an ``.opj`` (``Save`` writes an ``.opju`` beside it), so the Date format
bytes of the ``.opj`` property block come from Origin-written files in the corpus
(``DateTimeColumns.opj``) and from the ``.opju`` specimens, and the writer is judged the other way:
the file ``writer.opj_bytes`` makes is LOADED in an owned ``Origin.Application`` and the columns'
format, subformat and cell text are read back. Three files, one dataset (a date X with a time of
day, a clock, a number):

    new      the writer as it is now: format, pattern byte and the two Text & Numeric bits
    nibble   only offset 30 = the format (the attempt F-783 reverted): expected ``--``
    plain    no format written (the writer before this change): day numbers

plus a COPY of the corpus ``DateTimeColumns.opj`` (Origin-written Date / Time / Month / Day
columns) for the byte-to-pattern mapping of an older build. Output ``<out>/opj_format.json``
(default ``~/origin_specimens_w26/opj``), never into the repo. ``Origin.Application`` only.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/date_format_oracle.py
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import start  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

from quantized.datastruct import DataStruct  # noqa: E402
from quantized.io.origin_project import writer, writer_blocks  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w26" / "opj"
DAY0 = 2459000.0  # 2020-05-31 00:00


def dataset() -> DataStruct:
    """X: three instants (one with a time of day) as epoch seconds; B a number; C a clock."""
    days = np.array([DAY0, DAY0 + 31.75, DAY0 + 366.5])
    return DataStruct(
        time=(days - 2440587.0) * 86400.0,
        values=np.column_stack([[1.0, 2.0, 3.0], [23400.0, 64800.0, 0.0]]),
        labels=["number", "clock"],
        units=["", ""],
        metadata={
            "origin_book": "Dates",
            "time_is_datetime": True,
            "time_columns": {"clock": "clock"},
        },
    )


def variants(out: Path) -> dict[str, Path]:
    real = writer_blocks.prop_block
    files: dict[str, Path] = {}

    def nibble_only(*a: Any, **k: Any) -> bytes:
        fmt = k.get("fmt") if "fmt" in k else (a[5] if len(a) > 5 else None)
        p = bytearray(real(*a[:5]))
        if fmt is not None:
            p[30] = fmt
        return bytes(p)

    def plain(*a: Any, **k: Any) -> bytes:
        return real(*a[:5])

    for name, fn in (("new", real), ("nibble", nibble_only), ("plain", plain)):
        writer.wb.prop_block = fn  # type: ignore[attr-defined]
        try:
            files[name] = out / f"{name}.opj"
            files[name].write_bytes(writer.opj_bytes([dataset()]))
        finally:
            writer.wb.prop_block = real  # type: ignore[attr-defined]
    return files


def read_book(s: Any) -> list[dict[str, Any]]:
    """Format / subformat / cells of every column of the active sheet."""
    n = int(s.ltn("wks.ncols") or 0)
    cols = []
    for c in range(1, n + 1):
        cols.append(
            {
                "col": c,
                "format": s.ltn(f"wks.col{c}.format"),
                "subformat": s.ltn(f"wks.col{c}.subformat"),
                "cells": [s.lts(f"col({c})[{i}]$") for i in (1, 2, 3)],
                "numbers": [s.ltn(f"col({c})[{i}]") for i in (1, 2, 3)],
            }
        )
    return cols


def load_and_read(s: Any, src: Path, work: Path) -> dict[str, Any]:
    dst = work / ("copy_" + src.name)
    shutil.copyfile(src, dst)
    s.app.NewProject()
    ok = bool(s.app.Load(str(dst.resolve())))
    row: dict[str, Any] = {"loaded": ok}
    if ok:
        s.lt('string __b$ = ""; doc -e W { __b$ = "%H"; break; }')
        s.lt("win -a %(__b$);") if s.lts("__b$") else None
        row["book"] = s.lts("__b$")
        row["columns"] = read_book(s)
    s.app.NewProject()  # Origin keeps the file open until the project is replaced
    try:
        dst.unlink(missing_ok=True)
    except OSError:
        pass
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--corpus-file", type=Path, default=None)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    files = variants(args.out)
    if args.corpus_file:
        files["corpus_DateTimeColumns"] = args.corpus_file
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        for name, path in files.items():
            with s.deadline(120):
                rows[name] = load_and_read(s, path, args.out)
            print(name, json.dumps(rows[name])[:900], flush=True)
    finally:
        s.close()
    (args.out / "opj_format.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
