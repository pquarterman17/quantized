"""Every Pareto page's text sizes, the importer's against Origin's own read-back (F-995).

Imports each project (``opju_pareto_text``: ``pareto_text_pt`` of every page the importer folded
to the Stat Pareto), loads a COPY of it in ONE owned ``Origin.Application`` (``OriginSession``:
one instance, killed by its exact PID; no project is ever saved over) and reads, per page, the
tick numbers of layer 1's bottom and left and layer 2's right (``layer.x.label.pt``,
``layer.y.label.pt``, ``layer.y2.label.pt``), the drawn left and right axis titles
(``yl.fsize`` / ``yr.fsize``, only when ``show``) and the plot title (the layer format tree's
``PageTitle`` node, only when shown). Each size is ``matched`` (same number), ``unread`` (Origin
has it, the importer states none) or ``wrong`` (the importer states another number, or one for an
object Origin does not show). The count of ``wrong`` must be ZERO.

    uv run --with pywin32 --with numpy python tools/plot_corpus/pareto_text_census.py \
        --out C:/Users/patri/origin_specimens_w35 <project.opju | directory> ...
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from score_import import import_specimen  # noqa: E402
from variant_build import fmt_get  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

PLOT_TITLE = "Page/Layers/All/PageTitle"
# importer key -> (layer, LabTalk expression, the LabTalk ``show`` expression or "")
READS = {
    "tick_x": (1, "layer.x.label.pt", ""),
    "tick": (1, "layer.y.label.pt", ""),
    "tick_y2": (2, "layer.y2.label.pt", ""),
    "axis_title": (1, "yl.fsize", "yl.show"),
    "right_title": (2, "yr.fsize", "yr.show"),
}


def pareto_pages(path: Path) -> list[tuple[str, dict[str, int]]]:
    _books, figs, _fid = import_specimen(path)
    return [
        (str(f.get("name")), dict(f.get("pareto_text_pt") or {}))
        for f in figs
        if any(c.get("plotType") == "pareto" for c in f.get("curves") or [])
    ]


def com_sizes(s: Any, page: str) -> dict[str, float | None]:
    """Origin's size for each key, ``None`` where the object is not shown (nothing draws it)."""
    out: dict[str, float | None] = {}
    for key, (layer, expr, show) in READS.items():
        s.lt(f"win -a {page}; page.active = {layer}; layer -c;")
        shown = s.ltn(f"0; __d = {show}") if show else 1.0
        out[key] = s.ltn(f"0; __d = {expr}") if shown else None
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    if fmt_get(s, page, "-1", f"{PLOT_TITLE}/Show")["number"]:
        out["plot_title"] = fmt_get(s, page, "-1", f"{PLOT_TITLE}/Font/Size")["number"]
    else:
        out["plot_title"] = None
    return out


def judge(read: dict[str, int], com: dict[str, float | None]) -> dict[str, str]:
    verdict: dict[str, str] = {}
    for key, want in com.items():
        got = read.get(key)
        if want is None:
            verdict[key] = "wrong" if got is not None else "not_drawn"
        elif got is None:
            verdict[key] = "unread"
        else:
            verdict[key] = "matched" if float(got) == float(want) else "wrong"
    return verdict


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("paths", nargs="+", type=Path)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    tmp = args.out / "pareto_text_census" / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    files = sorted(f for p in args.paths for f in (p.rglob("*.opju") if p.is_dir() else [p]))
    rows: list[dict[str, Any]] = []
    session = OriginSession(args.out / "pareto_text_census" / "origin.pid").start()
    try:
        if not session.load_oc(HERE / "qz_tree.c", args.out / "pareto_text_census" / "_oc"):
            raise RuntimeError("qz_tree.c failed to compile")
        for src in files:
            pages = pareto_pages(src)
            if not pages:
                continue
            dst = tmp / "copy.opju"
            shutil.copyfile(src, dst)
            session.app.NewProject()
            if not session.app.Load(str(dst.resolve())):
                rows.append({"file": src.name, "status": "load failed"})
                continue
            for page, read in pages:
                com = com_sizes(session, page)
                rows.append(
                    {
                        "file": src.name,
                        "page": page,
                        "importer": read,
                        "origin": com,
                        "verdict": judge(read, com),
                    }
                )
            session.app.NewProject()
            dst.unlink(missing_ok=True)
    finally:
        session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    tally: dict[str, int] = {}
    for r in rows:
        for v in (r.get("verdict") or {}).values():
            tally[v] = tally.get(v, 0) + 1
    (args.out / "pareto_text_census" / "census.json").write_text(
        json.dumps({"pages": len(rows), "tally": tally, "rows": rows}, indent=1), encoding="utf-8"
    )
    print(f"{len(rows)} pages: {tally}")
    return 0 if not tally.get("wrong") else 1


if __name__ == "__main__":
    raise SystemExit(main())
