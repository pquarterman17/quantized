"""Read the DATA RANGE (first and last row) of every plot of corpus ``.opju`` pages FROM ORIGIN.

Wave 46 (``dead-pages`` lane). Origin plots rows i to j of a column ("Plot Details > Data"). The
importer reads that range from the curve record (``opju_curve_range``); this records Origin's own
answer so the decode can be judged against it. Per data plot of every layer: LabTalk
``get %C -b`` / ``get %C -e`` (the plot's first and last row, 1-based; ``-e`` of a whole column is
the column's last row), the data reference (``range -w``) and the X dataset.

Safety is ``curve_style_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a COPY of
each project is loaded and deleted, nothing is saved, 120 s per file, a timeout or failed Load
starts a fresh session. ``--only`` takes several substrings (a file matches when it contains any)::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/plot_range_oracle.py --out C:/Users/patri/origin_specimens_w46 \
        --only Figure_9 --only fig_6_b
"""

from __future__ import annotations

import argparse
import datetime
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from curve_style_oracle import new_session  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page (doc -e P) and "
    "layer (page.active = i+1) and data plot (layer.plot = N): range -w (the data reference), "
    "xof(%C), get %C -b / -e (the plot's first and last row, 1-based; double sentinel when unset)."
)
_UNSET = -987654.0


def read_layer(s: Any, page: str, li: int, tmp: Path) -> dict[str, Any]:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
    fwd = str((tmp / "tree.txt").resolve()).replace(chr(92), "/")
    n = int(s.ltn(f'qz_cs_file("{page}", {li}, "{fwd}")') or 0)  # the plot count (qz_curve.c)
    plots = []
    for pi in range(max(n, 0)):
        i = pi + 1
        s.lt(f"layer.plot = {i};")
        s.lt(f"range -w __rp = {i};")
        rec: dict[str, Any] = {"index": pi, "ref": s.lts('"%(__rp)"'), "dataset": s.lts('"%C"')}
        s.lt("%A = xof(%C);")
        rec["x_dataset"] = s.lts('"%A"')
        for opt in ("b", "e"):
            s.lt(f"double __g = {_UNSET};")
            s.lt(f"get %C -{opt} __g;")
            v = float(s.app.LTVar("__g"))
            rec[opt] = None if v == _UNSET else v
        plots.append(rec)
    return {"index": li, "plots": plots}


def read_project(s: Any, tmp: Path) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    for name in names:
        if name.startswith("sparkline"):
            continue
        s.lt(f"win -a {name};")
        nl = int(s.ltn("page.nlayers") or 0)
        pages.append({"name": name, "layers": [read_layer(s, name, li, tmp) for li in range(nl)]})
    return pages


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        return {"status": "ok", "pages": read_project(s, tmp)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", action="append", default=[], help="substring of the relative path")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "plot_range_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    files = [
        p
        for p in corpus_files(root)
        if not args.only or any(o in p.relative_to(root).as_posix() for o in args.only)
    ]
    target = odir / ("plot_range_partial.json" if args.only else "plot_range.json")
    # a partial run ADDS to what earlier partial runs read (keyed by path)
    data: dict[str, Any] = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(odir)
                    print(f"origin pid {session.owned.pid if session.owned else '?'}", flush=True)
                with session.deadline(args.deadline):
                    row = one_file(session, src, tmp)
            except Exception as exc:  # noqa: BLE001 - record, then start a fresh session
                timed_out = bool(session and session.timed_out)
                if session is not None:
                    session.close()
                session = None
                row = {"status": "timeout" if timed_out else "failed", "reason": repr(exc)[:300]}
            if row["status"] != "ok" and session is not None:
                session.close()
                session = None
            row["seconds"] = round(time.monotonic() - t0, 2)
            data[rel] = row
            data["_meta"] = {
                "method": METHOD,
                "date": datetime.date.today().isoformat(),
                "complete": False,
            }
            target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            print(
                f"[{i}/{len(files)}] {row['status']} {len(row.get('pages', []))} pages {rel}",
                flush=True,
            )
        data["_meta"]["complete"] = True
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
