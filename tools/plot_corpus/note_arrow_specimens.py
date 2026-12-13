"""Specimens of the note properties the import left undrawn: anchor, rotation and frame (wave 53).

One owned ``Origin.Application`` session (``OriginSession``: refuses to start beside another Origin,
kills the exact PID it recorded; NEVER ``Origin.ApplicationSI``). Every page is built from planted
data in a fresh project, ONE property varied from a control, and saved under ``--out`` (outside the
repo and outside ``test-data``); nothing of the corpus is touched.

Per specimen the run records what Origin says about the note (``attach``, ``anchor``, ``halign``,
``rotate``, ``showframe``, the page-unit box ``left`` / ``top`` / ``width`` / ``height``, and
``x`` / ``y``) and Origin's own picture (``expGraph`` PNG). ``note_arrow_judge.py``
unpacks the saved ``.opju`` and finds the bytes that carry each value.

    <out>/<family>/<variant>/{specimen.opju,specimen.png}
    <out>/readback.json

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/note_arrow_specimens.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path("C:/Users/patri/origin_specimens_w53")
FIELDS = (
    "attach", "x", "y", "left", "top", "width", "height", "anchor", "halign", "rotate",
    "showframe", "fsize", "color", "fillcolor", "transparency",
)  # fmt: skip
NOTE = "Note A"

# (family, variant) -> LabTalk lines run on the note ``N1`` after it is made (attach 0, anchor 1)
VARIANTS: dict[tuple[str, str], tuple[str, ...]] = {
    ("control", "base"): (),
    **{("anchor", f"a{a}"): (f"N1.anchor = {a};",) for a in (0, 3, 4, 5, 6, 7, 9)},
    **{("rotate", f"r{r}"): (f"N1.rotate = {r};",) for r in (30, 90, 180, 270, 330)},
    **{("frame", f"f{f}"): (f"N1.showframe = {f};",) for f in (1, 2, 3, 4, 5)},
    ("frame", "f1_fill_red"): ("N1.showframe = 1;", "N1.fillcolor = 2;"),
    ("frame", "f1_fill_blue"): ("N1.showframe = 1;", "N1.fillcolor = 4;"),
    ("frame", "f0_fill_red"): ("N1.fillcolor = 2;",),
    ("frame", "f1_fill_red_t50"): (
        "N1.showframe = 1;",
        "N1.fillcolor = 2;",
        "N1.transparency = 50;",
    ),
    **{
        ("turn", f"a{a}_r{r}"): (f"N1.anchor = {a};", f"N1.rotate = {r};")
        for a in (1, 3, 4, 5, 6, 7, 9)
        for r in (90, 180, 270)
    },
    ("turn", "a5_r30"): ("N1.anchor = 5;", "N1.rotate = 30;"),
    ("turn", "a1_r90_data"): ("N1.attach = 2;", "N1.rotate = 90;"),
    ("turn", "a7_r90_data"): ("N1.attach = 2;", "N1.anchor = 7;", "N1.rotate = 90;"),
    ("frame", "w0"): ("N1.showframe = 1;", "N1.linewidth = 0;"),
    ("frame", "w3"): ("N1.showframe = 1;", "N1.linewidth = 3;"),
    ("frame", "bc_red"): ("N1.showframe = 1;", "N1.bordercolor = 2;"),
    ("frame", "fill_blue_t30"): ("N1.fillcolor = 4;", "N1.transparency = 30;"),
    ("combo", "a9_r30_f1"): ("N1.anchor = 9;", "N1.rotate = 30;", "N1.showframe = 1;"),
    ("combo", "a7_r90"): ("N1.anchor = 7;", "N1.rotate = 90;"),
}  # fmt: skip


def build(s: Any, lines: tuple[str, ...]) -> str:
    """A fresh project: a scatter page with one note ``N1`` at the middle of the frame."""
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = str(s.lts('"%H"'))
    s.lt("wks.ncols = 2;")
    s.app.PutWorksheet(f"[{short}]1", [[float(i)] for i in range(1, 11)], 0, 0)
    s.app.PutWorksheet(f"[{short}]1", [[float(i * i)] for i in range(1, 11)], 0, 1)
    s.lt(f"win -a {short}; worksheet -s 1 0 2 0; worksheet -p 201 Scatter;")
    page = str(s.lts('"%H"'))
    s.lt(f"win -a {page}; page.active = 1;")
    s.lt(f'label -n N1 -a 4 50 "{NOTE}";')
    for line in lines:
        s.lt(line)
    return page


def read_note(s: Any) -> dict[str, Any]:
    return {f: s.ltn(f"N1.{f}") for f in FIELDS}


def run(out: Path, only: set[str]) -> dict[str, Any]:
    rows: dict[str, Any] = {}
    with OriginSession(out / "origin.pid") as s:
        for (fam, var), lines in VARIANTS.items():
            key = f"{fam}/{var}"
            if only and key not in only and fam not in only:
                continue
            dest = out / fam / var
            dest.mkdir(parents=True, exist_ok=True)
            page = build(s, lines)
            row: dict[str, Any] = {"lines": list(lines), "read": read_note(s)}
            s.lt(f"win -a {page};")
            fwd = str(dest.resolve()).replace("\\", "/")
            s.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
            row["saved"] = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
            rows[key] = row
            print(
                key,
                row["read"]["anchor"],
                row["read"]["rotate"],
                row["read"]["showframe"],
                flush=True,
            )
    return rows


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--only", nargs="*", default=[], help="families or family/variant keys")
    args = ap.parse_args()
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    rows = run(args.out, set(args.only))
    path = args.out / "readback.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    path.write_text(json.dumps(old | rows, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
