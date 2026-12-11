"""Origin's own Pareto-of-binned-data pages, read back (F-912, ``pareto-bin`` lane).

The `ParetoBin` page shape (MCM Graph1B / Graph2A) is not the `ParetoRaw` one the Stat Stage Pareto
fold proves (F-181). This builds specimens with Origin's OWN X-Function, ``plot_paretobin`` (called
with explicit arguments and ``dest:=graph``: the menu form opens a dialog and hangs over COM), from
a category column and a count column, and records for each variant

* the derived sheet(s) the X-Function writes (every column: name, long name, designation, values),
* every (x, y) point each plot of each layer draws (``qz_xyall.c``) and both layers' axes,
* the PNG and the saved ``.opju`` (Student writes ``.opju`` only),

so a decoder can be held to Origin value by value. Values stay in the scratch ``--out``.

Safety is ``origin_session``'s: ``Origin.Application`` only (never ``ApplicationSI``), refuses to
start beside another Origin, kills only the PID it recorded. One instance, closed at the end::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/paretobin_oracle.py --out <dir outside the repo>
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from origin_oracle import read_graph  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEADLINE = 90.0


@dataclass(frozen=True)
class Variant:
    name: str
    labels: tuple[str, ...]
    counts: tuple[float, ...]
    extra: str = ""  # extra X-Function arguments


# MCM Book1B's own bins (the corpus page, F-912): eleven categories, the last four at 2
_MCM = (
    ("Over Shelf Life", 33),
    ("Excessive Additives", 24),
    ("No Safety Labels", 12),
    ("Package Defect", 9),
    ("Excessive Bacteria", 6),
    ("Pesticide Residues", 5),
    ("Raw Material Defect", 3),
    ("Dented Lid", 2),
    ("Popped Safety Seal", 2),
    ("Freezer Burn", 2),
    ("Stain on Box", 2),
)
VARIANTS = (
    Variant("sorted", tuple(a for a, _ in _MCM), tuple(float(b) for _, b in _MCM)),
    # out of order: does the page keep the sheet's order or sort it?
    Variant(
        "unsorted",
        ("alpha", "beta", "gamma", "delta", "eps", "zeta"),
        (7.0, 31.0, 12.0, 3.0, 20.0, 9.0),
    ),
    Variant(
        "combine3",
        tuple(a for a, _ in _MCM),
        tuple(float(b) for _, b in _MCM),
        "combine:=1 threshold:=3",
    ),
    Variant(
        "combine_unsorted",
        ("alpha", "beta", "gamma", "delta", "eps", "zeta", "eta", "theta"),
        (7.0, 31.0, 1.0, 3.0, 20.0, 2.0, 9.0, 1.0),
        "combine:=1 threshold:=5",
    ),
)


def _cell(v: Any) -> Any:
    return v if isinstance(v, (str, int, float)) or v is None else str(v)


def read_sheets(s: OriginSession, book: str) -> list[dict[str, Any]]:
    s.lt(f"win -a {book};")
    sheets = []
    for si in range(1, int(s.ltn("page.nlayers") or 0) + 1):
        s.lt(f"page.active = {si};")
        name = s.lts("wks.name$")
        ncols = int(s.ltn("wks.ncols") or 0)
        cols = []
        for j in range(1, ncols + 1):
            cols.append(
                {
                    "short": s.lts(f"wks.col{j}.name$"),
                    "type": s.ltn(f"wks.col{j}.type"),
                    "long": s.lts(f"wks.col{j}.lname$"),
                }
            )
        raw = s.app.GetWorksheet(f"[{book}]{name}") if ncols else None
        rows = [[_cell(v) for v in r] for r in raw] if raw else []
        while rows and all(v in (None, "") for v in rows[-1]):
            rows.pop()  # GetWorksheet pads to the allocated rows
        for j, col in enumerate(cols):
            col["values"] = [r[j] if j < len(r) else None for r in rows]
        sheets.append({"name": name, "columns": cols})
    return sheets


def read_points(s: OriginSession, page: str, tmp: Path) -> list[list[dict[str, Any]]]:
    out = []
    s.lt(f"win -a {page};")
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
        n = int(s.ltn(f'qz_nplots("{page}", {li})') or 0)
        plots = []
        for pi in range(n):
            path = str((tmp / "xy.txt").resolve()).replace("\\", "/")
            k = int(s.ltn(f'qz_xy_file("{page}", {li}, {pi}, "{path}")') or 0)
            pts = []
            if k > 0:
                for line in (tmp / "xy.txt").read_text(encoding="utf-8").splitlines():
                    x, _, y = line.partition("\t")
                    if not line.strip():
                        continue
                    pts.append([float("nan" if v == "--" else v) for v in (x, y)])
            plots.append({"n": k, "points": pts})
        out.append(plots)
    return out


def build(s: OriginSession, v: Variant, dest: Path) -> dict[str, Any]:
    s.app.NewProject()
    dest.mkdir(parents=True, exist_ok=True)
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    book = s.lts('"%H"')
    s.lt("wks.ncols = 2; wks.col1.format = 2; wks.col1.type = 1; wks.col2.type = 1;")
    s.app.PutWorksheet(f"[{book}]1", [[x] for x in v.labels], 0, 0)
    s.app.PutWorksheet(f"[{book}]1", [[x] for x in v.counts], 0, 1)
    s.lt(f"win -a {book}; worksheet -s 1 0 2 0;")
    s.lt('string __g$ = ""; doc -e G { __g$ = "%(__g$)%H;"; }')
    before = set(s.lts("__g$").split(";"))
    cmd = f"plot_paretobin datarng:=[{book}]1!(1) countrng:=[{book}]1!(2) {v.extra} dest:=graph;"
    ok = s.lt(cmd)
    s.lt('string __g$ = ""; doc -e G { __g$ = "%(__g$)%H;"; }')
    new = [g for g in s.lts("__g$").split(";") if g and g not in before]
    row: dict[str, Any] = {"variant": v.name, "cmd": cmd, "execute_ok": ok, "pages": new}
    if not new:
        return {**row, "status": "no graph"}
    page = new[0]
    row["graph"] = read_graph(s, page)
    row["points"] = read_points(s, page, dest)
    row["sheets"] = read_sheets(s, book)
    s.lt(f"win -a {page};")
    fwd = str(dest.resolve()).replace("\\", "/")
    s.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
    row["saved"] = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
    row["status"] = "built"
    return row


def read_corpus_page(s: OriginSession, rel: str, page: str, tmp: Path) -> dict[str, Any]:
    """The same read-back of one page of a corpus project (a COPY; nothing is saved)."""
    root = find_corpus() / "public"
    dst = tmp / ("copy" + Path(rel).suffix.lower())
    shutil.copyfile(root / rel, dst)
    s.app.NewProject()
    if not s.app.Load(str(dst.resolve())):
        return {"status": "failed"}
    graph = read_graph(s, page)
    books = sorted(
        {
            str(p["ref"]).partition("]")[0].lstrip("[")
            for lay in graph["layers"]
            for p in lay["plots"]
        }
    )
    s.lt(f"win -a {page};")
    fwd = str(tmp.parent.joinpath(f"corpus_{page}").resolve()).replace("\\", "/")
    Path(fwd).mkdir(parents=True, exist_ok=True)
    s.lt(f'expGraph type:=png path:="{fwd}" filename:="origin" overwrite:=replace;')
    row = {
        "status": "built",
        "pages": [page],
        "cmd": f"corpus {rel} {page}",
        "graph": graph,
        "points": read_points(s, page, tmp),
        "sheets": [sh for b in books for sh in read_sheets(s, b)],
    }
    s.app.NewProject()
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus-page", action="append", default=[], help='"<rel under public/>=Page"')
    ap.add_argument("--variant", action="append", choices=[v.name for v in VARIANTS])
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    s = OriginSession(args.out / "origin.pid").start()
    try:
        for name in ("qz_oracle.c", "qz_curve.c", "qz_xyall.c"):
            if not s.load_oc(HERE / name, args.out / "_oc"):
                raise RuntimeError(f"{name} failed to compile")
        for target in args.corpus_page:
            rel, _, page = target.partition("=")
            tmp = args.out / "_tmp"
            tmp.mkdir(parents=True, exist_ok=True)
            with s.deadline(DEADLINE):
                row = read_corpus_page(s, rel, page, tmp)
            (args.out / f"corpus_{page}").mkdir(exist_ok=True)
            (args.out / f"corpus_{page}" / "oracle.json").write_text(
                json.dumps(row, indent=1, ensure_ascii=False, default=str), encoding="utf-8"
            )
            print(page, row["status"], flush=True)
        for v in VARIANTS:
            if args.variant is not None and v.name not in args.variant:
                continue
            if args.corpus_page and not args.variant:
                continue
            with s.deadline(DEADLINE):
                row = build(s, v, args.out / v.name)
            (args.out / v.name / "oracle.json").write_text(
                json.dumps(row, indent=1, ensure_ascii=False, default=str), encoding="utf-8"
            )
            print(v.name, row["status"], flush=True)
    finally:
        s.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
