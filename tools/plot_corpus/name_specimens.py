"""Which short names can Origin store for a worksheet column? Ask Origin (COM), save the answer.

One owned ``Origin.Application`` instance (``origin_session.OriginSession``). For each candidate
name a NEW workbook is made, column B is renamed with ``wks.col2.name$ = "<name>"``, the name
Origin KEPT is read back (``wks.col2.name$``, plus the book's short name), a few numbers are written
and the workbook is saved to ``<out>/<case>.opju`` (our own new files, never a corpus project). The
read-back goes to ``<out>/names.json``; ``name_judge`` mode then imports every saved workbook and
says which columns the import returns under which names.

    uv run --with pywin32 python tools/plot_corpus/name_specimens.py build --out <dir>
    uv run python tools/plot_corpus/name_specimens.py judge --out <dir>

Nothing of the output is committed (specimens stay under ``origin_specimens_w47``).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I omits the script dir

# What a user can type into Short Name, or what an import writes there: dots, spaces, underscores,
# a leading digit, non-ASCII, one character, the longest Origin accepts, a name that already
# looks like Origin's own ``Col.Y2`` attached dataset.
CANDIDATES = [
    "a.",
    "Abs.",
    "Wavelengthnm.",
    "x.y",
    ".x",
    "a..",
    "a b",
    "a_b",
    "_a",
    "1a",
    "9",
    "a1",
    "é",
    "Δx",
    "q",
    "AAAAAAAAAAA",
    "A1234567890123456",
    "col.Y2",
    "a-b",
    "a+b",
    "a(b)",
    "a%",
]


def build(out: Path) -> int:
    from origin_session import OriginSession

    out.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, object]] = []
    with OriginSession(out / "origin.pid") as s, s.deadline(600):
        for i, name in enumerate(CANDIDATES):
            case = f"case{i:02d}"
            s.lt(f'newbook name:="{case}" sheet:=1 option:=lsname;')
            s.lt("wks.ncols = 3;")
            s.lt("wks.col1.name$ = A;")  # keep A as the X column
            s.lt(f'wks.col2.name$ = "{name}";')
            kept = s.lts("wks.col2.name$")
            s.lt('wks.col2.lname$ = "long " + wks.col2.name$;')
            s.lt("col(A) = {1, 2, 3}; wks.col2 = {10, 20, 30}; wks.col3 = {7, 8, 9};")
            path = str((out / f"{case}.opju").resolve()).replace("/", "\\")
            s.lt(f'save "{path}";')
            results.append(
                {
                    "case": case,
                    "asked": name,
                    "kept": kept,
                    "book": s.lts("page.name$"),
                    "columns": [s.lts(f"wks.col{j}.name$") for j in (1, 2, 3)],
                }
            )
            s.lt("win -cd %H;")  # close the workbook
    (out / "names.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), "utf-8")
    for r in results:
        print(r["case"], repr(r["asked"]), "->", repr(r["kept"]), r["columns"])
    return 0


def judge(out: Path) -> int:
    from quantized.io.origin_project.opju import parse_opju

    results = json.loads((out / "names.json").read_text("utf-8"))
    bad = 0
    for r in results:
        got = parse_opju(out / f"{r['case']}.opju")
        names = [c for cols in got.books.values() for c, _ in cols]
        kept = r["kept"]
        ok = kept in names
        bad += not ok
        print(f"{'ok ' if ok else 'LOST'} asked={r['asked']!r} kept={kept!r} import={names}")
    return 1 if bad else 0


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("mode", choices=["build", "judge"])
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    return build(args.out) if args.mode == "build" else judge(args.out)


if __name__ == "__main__":
    sys.exit(main())
