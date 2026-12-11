"""Read back, FROM ORIGIN, what each census page that opens empty here really is.

Input is ``empty_pages_census.py``'s JSON: the projects holding a filtered layer or an
unrecovered graph page. Each project is loaded (a COPY, one at a time) in an owned
``Origin.Application`` session (``OriginSession``; never ``ApplicationSI``) and, for EVERY
graph page of it, per layer and plot, this records the plot-type id, the data reference
(``range -w``), the dataset, whether its book exists in the project, and the points Origin
draws (``qz_xvals.c``: ``DataPlot::GetDataPoints``). Nothing is saved; 120 s per file.
Names and counts only: no cell values are kept (first/last X are dropped).

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/empty_pages_oracle.py --census CENSUS.json --out DIR
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, find_corpus  # noqa: E402
from curve_style_oracle import new_session, read_tree_file  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def read_layer(s: Any, page: str, li: int, tmp: Path) -> dict[str, Any]:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
    tree = str((tmp / "tree.txt").resolve()).replace("\\", "/")
    xv = str((tmp / "xv.txt").resolve()).replace("\\", "/")
    n = int(s.ltn(f'qz_cs_file("{page}", {li}, "{tree}")') or 0)
    _layer, trees = read_tree_file(tmp / "tree.txt") if n > 0 else ({}, [])
    plots = []
    for pi in range(max(n, 0)):
        s.lt(f"layer.plot = {pi + 1}; range -w __rp = {pi + 1};")
        ref = s.lts('"%(__rp)"')
        m = re.match(r"\[([^\]]+)\]", ref)
        book = m.group(1) if m else ""
        rec: dict[str, Any] = {
            "ref": ref,
            "dataset": s.lts('"%C"'),
            "plot_type": trees[pi]["plot_type"] if pi < len(trees) else None,
            "book": book,
            "book_exists": bool(book) and bool(s.ltn(f"exist({book})")),
        }
        pts = s.ltn(f'qz_xv_file("{page}", {li}, {pi}, "{xv}")')
        rec["points"] = None if pts is None else int(pts)
        plots.append(rec)
    return {"index": li, "plots": plots}


def read_project(s: Any, tmp: Path) -> dict[str, Any]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    pages = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    s.lt('string __wb$ = ""; doc -e W { __wb$ = __wb$ + "%H" + "|"; }')
    books = [n for n in str(s.app.LTStr("__wb$")).split("|") if n]
    s.lt('string __mb$ = ""; doc -e M { __mb$ = __mb$ + "%H" + "|"; }')
    mats = [n for n in str(s.app.LTStr("__mb$")).split("|") if n]
    out: dict[str, Any] = {}
    for name in pages:
        if name.startswith("sparkline"):
            continue
        s.lt(f"win -a {name};")
        nl = int(s.ltn("page.nlayers") or 0)
        out[name] = [read_layer(s, name, li, tmp) for li in range(nl)]
    return {"pages": out, "books": books, "matrices": mats}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--census", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="", help="substring filter on the relative path")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = (args.corpus or find_corpus()) / "public"
    census = json.loads(args.census.read_text(encoding="utf-8"))
    targets = sorted(
        rel
        for rel, v in census.items()
        if isinstance(v, dict) and (v.get("filtered") or v.get("unrecovered")) and args.only in rel
    )
    odir = args.out / "empty_pages_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    target = odir / "oracle.json"
    result: dict[str, Any] = (
        json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    )
    s = new_session(odir)
    s.load_oc(HERE / "qz_xvals.c", odir / "_oc")
    try:
        for rel in targets:
            if rel in result and result[rel].get("status") == "ok":
                continue
            src = root / rel
            dst = tmp / ("copy" + src.suffix.lower())
            shutil.copyfile(src, dst)
            try:
                with s.deadline(args.deadline):
                    s.app.NewProject()
                    if s.app.Load(str(dst.resolve())):
                        result[rel] = {"status": "ok", **read_project(s, tmp)}
                    else:
                        result[rel] = {"status": "failed", "reason": "Load returned false"}
                    s.app.NewProject()
            except Exception as e:  # noqa: BLE001 - a hang or crash is a datum
                result[rel] = {"status": "error", "reason": f"{type(e).__name__}: {e}"[:200]}
                if s.timed_out:
                    s.close()
                    s = new_session(odir)
                    s.load_oc(HERE / "qz_xvals.c", odir / "_oc")
            finally:
                try:
                    dst.unlink(missing_ok=True)
                except OSError:  # Origin still holds the copy; the next file overwrites it
                    pass
            target.write_text(json.dumps(result, indent=1), encoding="utf-8")
            print(rel, result[rel]["status"], flush=True)
    finally:
        s.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
