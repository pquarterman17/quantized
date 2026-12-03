"""Read every corpus ``.opju``'s PAGE size and the page-unit boxes of its text objects FROM ORIGIN.

Wave 43 (``page-size-notes`` lane). ``opju_page_size`` could not decode the size of many 2026b
graph pages, and a note attached to the PAGE (attach 1: panel labels "(a)", "(b)") cannot be placed
without it (ledger F-339). This records Origin's own answer, per graph page:

* ``page.width`` / ``page.height`` / ``page.resx`` / ``page.resy`` / ``page.unit``;
* per layer ``layer.left`` / ``.top`` / ``.width`` / ``.height`` / ``.unit`` (percent of the page
  when ``unit`` is 1);
* per text object and legend: ``attach`` and the box ``left`` / ``top`` / ``width`` / ``height`` in
  PAGE units (the properties Origin keeps for the box on the page, whatever the attach mode),
  next to the ``x`` / ``y`` of the legend oracle (the axis units of the attach mode).

Safety is ``legend_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a COPY of each
project is loaded and deleted, nothing is saved, 120 s per file, a timeout or failed Load starts a
fresh session. Output, written after EVERY file (``_meta.complete`` is false until the last)::

    <out>/page_size_oracle/page_size.json     keyed by corpus-relative path

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/page_size_oracle.py --out C:/Users/patri/origin_specimens_w35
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
from legend_oracle import FURNITURE, start_session  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

PAGE_FIELDS = ("width", "height", "resx", "resy", "unit", "nlayers")
LAYER_FIELDS = ("left", "top", "width", "height", "unit")
BOX_FIELDS = ("attach", "x", "y", "left", "top", "width", "height", "anchor", "halign", "rotate")
METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page (doc -e P): "
    "page.width/height/resx/resy/unit/nlayers; per layer (page.active = i+1) layer.left/top/"
    "width/height/unit; per non-furniture object (names from qz_objects, Origin C) and the "
    "Legend: attach, x, y, the page-unit box left/top/width/height, and anchor, halign, rotate."
)


def read_box(s: Any, name: str) -> dict[str, Any]:
    rec: dict[str, Any] = {"name": name}
    for f in BOX_FIELDS:
        rec[f] = s.ltn(f"{name}.{f}")
    return rec


def read_layer(s: Any, page: str, index: int) -> dict[str, Any]:
    s.lt(f'string __o$ = ""; __o$ = qz_objects("{page}", {index})$;')
    names = [n for n in str(s.app.LTStr("__o$")).split(";") if n]
    s.lt(f"win -a {page}; page.active = {index + 1};")
    rec: dict[str, Any] = {"index": index}
    for f in LAYER_FIELDS:
        rec[f] = s.ltn(f"layer.{f}")
    boxes = []
    for n in names:
        if n == "Legend":
            if s.ltn("exist(Legend, 16)"):
                boxes.append(read_box(s, "legend"))
        elif not FURNITURE.match(n) and s.ltn(f"exist({n}, 16)"):
            boxes.append(read_box(s, n))
    rec["objects"] = boxes
    return rec


def read_project(s: Any) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    for name in names:
        if name.startswith("sparkline"):
            continue
        s.lt(f"win -a {name};")
        rec: dict[str, Any] = {"name": name}
        for f in PAGE_FIELDS:
            rec[f] = s.ltn(f"page.{f}")
        n_layers = int(rec["nlayers"] or 0)
        rec["layers"] = [read_layer(s, name, li) for li in range(n_layers)]
        pages.append(rec)
    return pages


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / "copy.opju"
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        pages = read_project(s)
        return {"status": "ok", "pages": pages, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def totals(data: dict[str, Any]) -> dict[str, int]:
    pages = boxes = attach1 = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            pages += 1
            for layer in page["layers"]:
                boxes += len(layer["objects"])
                attach1 += sum(1 for o in layer["objects"] if o["attach"] == 1)
    return {"pages": pages, "objects": boxes, "attach1": attach1}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="", help="substring filter on the relative path")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "page_size_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    target = odir / ("page_size_partial.json" if partial else "page_size.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [p for p in corpus_files(root) if args.only in p.relative_to(root).as_posix()]
    if args.limit:
        files = files[: args.limit]

    def write(complete: bool, s: Any | None) -> None:
        meta = dict(data.get("_meta", {}))
        meta.update({"method": METHOD, "date": datetime.date.today().isoformat()})
        meta["complete"] = complete
        if s is not None:
            meta["origin_version"] = s.ltn("@V")
        data["_meta"] = meta
        meta["totals"] = totals(data)
        target.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")

    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            if args.resume and data.get(rel, {}).get("status") == "ok":
                continue
            t0 = time.monotonic()
            try:
                if session is None:
                    session = start_session(odir)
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
            write(False, session)
            n_pages = len(row.get("pages", []))
            print(f"[{i}/{len(files)}] {row['status']} {n_pages} pages {rel}", flush=True)
        write(not partial, session)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
