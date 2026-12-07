"""Read every corpus ``.opju``'s histogram (plot 219) layers' LIVE bins FROM ORIGIN.

Wave 36, round 2 (``hist-bins-oracle`` lane). A histogram layer's saved bin triple (begin, end,
width; ledger F-151 / F-160) is what the decoder reads, but Origin may redraw a layer on load
(``AutoBin``) so the file's triple can lag what Origin shows. This tool records the live values;
``hist_bins_compare.py`` (no COM) sets them against the saved triples. For each graph page and each
layer whose data plots include type 219 it stores::

    <out>/hist_bins_oracle/hist_bins.json    file -> pages -> page -> layers -> layer index

with the layer's plot-type ids, plot count, ``x.from`` / ``x.to`` and the Histogram node tags
``AutoBin``, ``BinBegin``, ``BinEnd``, ``BinSize``, ``BinSpace``, ``ByIntervals``, ``HideBins``,
``DataHeight`` (the node ``qz_hist.c`` dumps; its box/violin siblings are not kept). Written after
EVERY file (``_meta.complete`` is false until the last).

Safety, beyond ``origin_session``'s (``Origin.Application`` only, refuses to start beside another
Origin, exact-PID kill, per-file deadline): a COPY of each project is loaded from
``<out>/hist_bins_oracle/_tmp`` and deleted afterwards, so a corpus file is never opened for
writing;
nothing is ever saved and no ``doc -s`` is sent (the next file starts with ``NewProject``);
a timeout or failed Load closes the session and the next file gets a fresh one; the huge projects
go last. Plot types come from ``qz_hl.c`` (read-only); ``plottreemapm`` is never called.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/hist_bins_oracle.py --out C:/Users/patri/origin_specimens_w35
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

from axis_title_oracle import corpus_files, find_corpus  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_hist import dump_hist  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

HIST_PLOT = 219
TOOLS_C = ("qz_hist.c", "qz_hl.c")
DEADLINE = 120.0
#: the Histogram-node tags kept (the node also carries box / violin / percentile settings)
KEEP_TAGS = (
    "AutoBin",
    "BinBegin",
    "BinEnd",
    "BinSize",
    "BinSpace",
    "ByIntervals",
    "HideBins",
    "DataHeight",
)
METHOD = (
    "app.Load of a copy in an owned Origin.Application session; per graph page (doc -e P) and "
    "layer (page.active): qz_hl.c plot-type ids; for layers with a 219 plot, layer.x.from / .to "
    "and the layer's Histogram node via qz_hist.c (qz_lhist_file). Layers without a 219 plot "
    "are not kept."
)


def parse_node(lines: dict[str, str]) -> dict[str, float | None]:
    """The ``KEEP_TAGS`` of a dumped Histogram node as numbers (``None`` when absent / ``--``)."""
    out: dict[str, float | None] = {}
    for tag in KEEP_TAGS:
        raw = lines.get(f"/{tag}")
        if raw is None:
            continue
        num = raw.rpartition("|")[2]
        try:
            out[tag] = float(num)
        except ValueError:
            out[tag] = None
    return out


def parse_types(text: str) -> list[int]:
    """A ``;``-joined list of plot-type ids as ints; an ``ERR ...`` reply gives ``[]``."""
    if text.startswith("ERR"):
        return []
    return [int(float(t)) for t in text.split(";") if t]


def read_layer(s: Any, page: str, li: int, scratch: Path) -> dict[str, Any] | None:
    """The record of layer ``li`` (1-based) of the active page, or ``None`` with no 219 plot."""
    types = parse_types(s.lts(f'qz_hl_types("{page}", {li - 1})$'))
    n_hist = sum(1 for t in types if t == HIST_PLOT)
    if not n_hist:
        return None
    lines = dump_hist(s, page, li - 1, scratch / "h.txt")
    return {
        "index": li - 1,
        "plot_types": types,
        "n_plots": len(types),
        "n_hist_plots": n_hist,
        "x_from": s.ltn("layer.x.from"),
        "x_to": s.ltn("layer.x.to"),
        "histogram": parse_node(lines),
        "histogram_node_read": bool(lines),
    }


def read_project(s: Any, scratch: Path) -> dict[str, Any]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: dict[str, Any] = {}
    scanned = 0
    for name in names:
        if name.startswith("sparkline"):  # worksheet-embedded sparklines, not figures
            continue
        s.lt(f"win -a {name};")
        scanned += 1
        n_layers = int(s.ltn("page.nlayers") or 0)
        layers: dict[str, Any] = {}
        for li in range(1, n_layers + 1):
            s.lt(f"page.active = {li};")
            rec = read_layer(s, name, li, scratch)
            if rec is not None:
                layers[str(li - 1)] = rec
        if layers:
            pages[name] = {
                "long_name": s.lts("page.longname$"),
                "n_layers": n_layers,
                "layers": layers,
            }
    return {"pages": pages, "pages_scanned": scanned}


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / "copy.opju"
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        body = read_project(s, tmp)
        return {"status": "ok", **body, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:  # Origin may still hold the copy open; the end-of-run rmtree gets it
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def start(odir: Path) -> OriginSession:
    session = OriginSession(odir / "origin.pid").start()
    for name in TOOLS_C:
        if not session.load_oc(HERE / name, odir / "_oc"):
            session.close()
            raise RuntimeError(f"{name} failed to compile")
    return session


def meta(s: Any | None, complete: bool, prior: dict[str, Any]) -> dict[str, Any]:
    out = dict(prior)
    out.update({"method": METHOD, "date": datetime.date.today().isoformat(), "complete": complete})
    if s is not None:
        out["origin_version"] = s.ltn("@V")
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="", help="substring filter on the relative path (smoke test)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "hist_bins_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    target = odir / ("hist_bins_partial.json" if partial else "hist_bins.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [p for p in corpus_files(root) if args.only in p.relative_to(root).as_posix()]
    if args.limit:
        files = files[: args.limit]

    def write(complete: bool, s: Any | None) -> None:
        data["_meta"] = meta(s, complete, data.get("_meta", {}))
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
                    session = start(odir)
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
            n_l = sum(len(p["layers"]) for p in row.get("pages", {}).values())
            print(f"[{i}/{len(files)}] {row['status']} {n_l} hist layers {rel}", flush=True)
        write(not partial, session)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
