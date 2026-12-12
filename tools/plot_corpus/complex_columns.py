"""Complex worksheet-column specimens and Origin's own read-back (ledger F-998 on).

Builds small ``.opju`` projects whose worksheets hold columns of Origin's Complex numeric
type next to ordinary double and text columns, plus the controls that must NOT read as complex,
and records Origin's OWN value of every cell as the reference. For each specimen::

    <out>/<name>/specimen.opju   app.Save (Student writes .opju only)
    <out>/<name>/readback.json   per column: Origin's internal type, and for a complex column
                                 the real and imaginary part of every row (``null`` = blank)
    <out>/manifest.json          Origin version and one line per specimen

The reference is ``qz_cx.c``: a ``vector<complex>`` read through Origin C's ``Column`` object
(and the real part again through LabTalk ``col(n)[row]``), never through a reader of ours.
Process safety is ``origin_session``'s: ``Origin.Application`` only (never ``ApplicationSI``),
refuses to start beside another Origin, closes only the exact PID it recorded. ``--out`` inside
the repo or the private ``test-data`` corpus is refused::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/complex_columns.py --out <dir outside the repo>
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

NAN = float("nan")
NANUM = -1.23456789e-300  # Origin's blank number
FSI_DOUBLE, FSI_COMPLEX = 6, 10  # Origin C ``GetInternalDataType`` of those two columns
DEFAULT_TIMEOUT = 120.0

# (real, imaginary): all four quadrants, a pure imaginary, a pure real, zero, a blank cell, a
# cell with ONE blank part either way, huge and tiny magnitudes, negative zero's neighbours.
QUADRANTS: list[tuple[float, float]] = [
    (3.0, 4.0),
    (-3.0, 4.0),
    (-3.0, -4.0),
    (3.0, -4.0),
    (0.0, 5.0),
    (7.0, 0.0),
    (0.0, 0.0),
    (NAN, NAN),
    (1e150, -2e150),
    (1e-200, 3e-210),
    (NAN, 2.25),
    (5.5, NAN),
    (0.0, -2.0),
    (-0.5, 0.125),
]


@dataclass(frozen=True)
class Col:
    """One column. ``kind``: ``complex`` (``values`` are pairs), ``double`` or ``text``."""

    name: str
    kind: str
    values: list[Any]
    designation: int = 1  # LabTalk ``wks.colN.type``: 1 Y, 4 X, 0 disregard


@dataclass(frozen=True)
class Spec:
    name: str
    cols: tuple[Col, ...]
    note: str = ""
    # LabTalk run after the columns are filled; ``{book}`` is the book's short name
    steps: tuple[str, ...] = field(default=())


def _x(n: int) -> Col:
    return Col("X", "double", [float(i) for i in range(1, n + 1)], 4)


def _pairs_random(n: int, seed: int) -> list[tuple[float, float]]:
    r = np.random.default_rng(seed)
    mag = 10.0 ** r.uniform(-3, 3, n)
    ph = r.uniform(-math.pi, math.pi, n)
    return [(float(m * math.cos(p)), float(m * math.sin(p))) for m, p in zip(mag, ph, strict=True)]


def _re(pairs: list[tuple[float, float]]) -> list[float]:
    return [p[0] for p in pairs]


def _im(pairs: list[tuple[float, float]]) -> list[float]:
    return [p[1] for p in pairs]


_N = len(QUADRANTS)
_RUNS = [(2.0, -1.0)] * 15 + [(0.0, 0.0)] * 10 + _pairs_random(15, 7)
_SECOND = [(a * 2.0, -b) for a, b in QUADRANTS]

SPECIMENS: tuple[Spec, ...] = (
    Spec(
        "quadrants",
        (_x(_N), Col("Z", "complex", QUADRANTS)),
        "one complex column: four quadrants, pure imaginary/real, zero, blanks, extremes",
    ),
    Spec(
        "mixed",
        (
            _x(_N),
            Col("B", "complex", QUADRANTS),
            Col("C", "double", [float(i) * 0.5 for i in range(_N)]),
            Col("D", "text", [f"row{i}" for i in range(_N)]),
            Col("E", "complex", _SECOND),
            Col("F", "double", [float(i) ** 2 for i in range(_N)]),
        ),
        "a sheet mixing two complex columns with double and text columns",
    ),
    Spec(
        "runs",
        (_x(40), Col("Z", "complex", _RUNS), Col("W", "double", [1.5] * 40)),
        "constant runs of one complex value, then distinct values",
    ),
    Spec(
        "long",
        (_x(300), Col("Z", "complex", _pairs_random(300, 11))),
        "300 random complex values over six decades of magnitude",
    ),
    Spec(
        "no_phase",
        (_x(8), Col("Z", "complex", [(float(i), 0.0) for i in range(8)])),
        "a complex column whose imaginary parts are all zero",
    ),
    Spec(
        "empty_and_short",
        (
            _x(12),
            Col("Z", "complex", [(NAN, NAN)] * 12),
            Col("S", "complex", QUADRANTS[:3]),
            Col("D", "double", [float(i) for i in range(12)]),
        ),
        "a complex column with no data, and one with 3 rows beside 12",
    ),
    Spec(
        "formula",
        (_x(_N), Col("Z", "complex", QUADRANTS)),
        "a complex column some rows of which are set by assignment after the fill",
        (
            "win -a {book}; col(2)[2] = 9;",
            "win -a {book}; col(2)[3] = col(2)[1] * 2;",
        ),
    ),
    Spec(
        "toggle_complex",
        (
            _x(_N),
            Col("B", "complex", QUADRANTS),
            Col("C", "double", [p[1] for p in QUADRANTS]),
        ),
        "toggle pair, complex side: B complex, C double holding the imaginary parts",
    ),
    Spec(
        "toggle_double",
        (
            _x(_N),
            Col("B", "double", [p[0] for p in QUADRANTS]),
            Col("C", "double", [p[1] for p in QUADRANTS]),
        ),
        "toggle pair, negative control: the same sheet with B a double of the real parts",
    ),
    Spec(
        "double_control",
        (
            _x(2 * _N),
            Col("B", "double", [v for p in QUADRANTS for v in p]),
            Col("C", "double", [p[0] for p in QUADRANTS]),
        ),
        "negative control: a double column holding re, im interleaved (2n rows) must not decode "
        "as complex",
    ),
)


def refuse_out(out: Path) -> None:
    """Exit unless ``out`` is outside this repo and the private ``test-data`` corpus."""
    out = out.resolve()
    repo = HERE.parents[1]
    forbidden = [repo] + [p / "test-data" for p in repo.parents if (p / "test-data").exists()]
    for bad in forbidden:
        if out == bad or bad in out.parents:
            raise SystemExit(f"refusing --out {out}: inside {bad}")


def _cell(v: float) -> float | None:
    """A read-back number for JSON: Origin's blank (or NaN) is ``None``."""
    return None if v != v or v == NANUM else float(v)


def _put(session: Any, book: str, ci: int, values: list[float]) -> None:
    session.app.PutWorksheet(f"[{book}]1", [[v] for v in values], 0, ci)


def build(session: Any, spec: Spec, dest: Path) -> dict[str, Any]:
    """Build ``spec`` in a fresh project, save it, and return Origin's read-back of it."""
    dest.mkdir(parents=True, exist_ok=True)
    session.app.NewProject()
    session.lt('newbook name:="Scratch" sheet:=1 option:=lsname;')
    scratch = str(session.lts('"%H"'))
    session.lt("wks.ncols = 2;")
    session.lt('newbook name:="CxSpec" sheet:=1 option:=lsname;')
    book = str(session.lts('"%H"'))
    session.lt(f"wks.ncols = {len(spec.cols)};")
    for ci, col in enumerate(spec.cols, start=1):
        session.lt(f'wks.col{ci}.lname$ = "{col.name}";')
        if col.kind == "text":
            session.lt(f"wks.col{ci}.format = 2;")
        session.lt(f"wks.col{ci}.type = {col.designation};")
        if col.kind == "complex":
            _put(session, scratch, 0, [p[0] for p in col.values])
            _put(session, scratch, 1, [p[1] for p in col.values])
            n = session.ltn(f'qz_cx_fill("{book}", {ci}, "{scratch}", 1, 2)')
            if n != len(col.values):
                raise RuntimeError(f"{spec.name}: qz_cx_fill returned {n}")
        else:
            session.app.PutWorksheet(f"[{book}]1", [[v] for v in col.values], 0, ci - 1)
    for step in spec.steps:
        session.lt(step.format(book=book))
    session.lt(f"win -a {scratch}; win -c {scratch};")  # the scratch book is not a specimen
    path = dest / "specimen.opju"
    session.app.Save(str(path.resolve()))
    return {"book": book, "columns": read_back(session, book, spec)}


def read_back(session: Any, book: str, spec: Spec) -> list[dict[str, Any]]:
    """Origin's own value of every cell of every column of ``book``."""
    out: list[dict[str, Any]] = []
    session.lt(f"win -a {book};")
    for ci, col in enumerate(spec.cols, start=1):
        kind = session.ltn(f'qz_cx_type("{book}", {ci})')
        rows = len(col.values)
        if col.kind == "complex":
            rows = int(session.ltn(f'qz_cx_rows("{book}", {ci})') or 0)
        row: dict[str, Any] = {"name": col.name, "kind": col.kind, "internal_type": kind}
        if col.kind == "complex":
            row["re"] = [
                _cell(session.ltn(f'qz_cx_get("{book}", {ci}, {r}, 0)')) for r in range(1, rows + 1)
            ]
            row["im"] = [
                _cell(session.ltn(f'qz_cx_get("{book}", {ci}, {r}, 1)')) for r in range(1, rows + 1)
            ]
            # the real part again, by a second route (LabTalk shows the real part of a cell)
            row["re_labtalk"] = [_cell(session.ltn(f"col({ci})[{r}]")) for r in range(1, rows + 1)]
        elif col.kind == "text":
            row["text"] = [str(session.lts(f"col({ci})[{r}]$")) for r in range(1, rows + 1)]
        else:
            row["values"] = [_cell(session.ltn(f"col({ci})[{r}]")) for r in range(1, rows + 1)]
        out.append(row)
    return out


def main(argv: list[str] | None = None) -> int:
    from origin_session import OriginSession

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--only", action="append", choices=[s.name for s in SPECIMENS])
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    session = OriginSession(args.out / "origin.pid").start()
    manifest: dict[str, Any] = {"specimens": {}}
    try:
        if not session.load_oc(HERE / "qz_cx.c", args.out / "_oc"):
            raise RuntimeError("qz_cx.c failed to compile")
        manifest["origin_version"] = session.ltn("system.version")
        for spec in SPECIMENS:
            if args.only and spec.name not in args.only:
                continue
            with session.deadline(DEFAULT_TIMEOUT):
                result = build(session, spec, args.out / spec.name)
            (args.out / spec.name / "readback.json").write_text(
                json.dumps({"note": spec.note, **result}, indent=1), encoding="utf-8"
            )
            manifest["specimens"][spec.name] = spec.note
            print(f"{spec.name}: saved", flush=True)
    finally:
        session.close()
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
