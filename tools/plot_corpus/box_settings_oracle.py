"""Read every BOX plot's SETTINGS of every corpus ``.opju`` graph page FROM ORIGIN.

Wave 49 (``box-settings`` lane). A box page opens in the app with the app's box (its whisker rule,
every outlier, no mean marker); the author chose otherwise. This records Origin's own answer for
every layer that holds a box-family plot (plot type 206: box, violin, strip, column scatter):

* the LAYER's box settings, the format tree's ``/Histogram/BoxChart``, ``/Histogram/Percentile``
  and ``/Histogram/Distribution`` leaves (box style and range, whisker range and coefficient,
  outliers, the mean / median / percentile symbols, the distribution curve of a violin);
* per box plot, the plot's own leaves that draw it: box and whisker lines, outlier symbols,
  fill and edge (``Patterns``), width and gap (``Spacing``), quantile method (``Computation``),
  group increments (``Groups``), the symbol and its colours.

Safety is ``curve_style_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a COPY of
each project is loaded and deleted, nothing is saved, 120 s per file, a timeout or failed Load
starts a fresh session. Two additions for a long run: ``--stop-file`` (a file whose existence ends
the run BETWEEN files, never a task kill) and a result file rewritten after every file
(``_meta.complete`` is false until the last)::

    <out>/box_settings_oracle/box_settings.json     keyed by corpus-relative path

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/box_settings_oracle.py --out C:/Users/patri/origin_specimens_w35 \
        --only Significance_boxplot --stop-file C:/Users/patri/bs49.stop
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
from legend_oracle import start_session  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

BOX_PLOT_TYPE = 206
ROOT = "/Page/Layers/All"
LAYER_PREFIXES = ("/Histogram/BoxChart/", "/Histogram/Percentile/", "/Histogram/Distribution/")
# A plot that sits in a group has its leaves under ``/Groups/All/``, a lone one under
# ``/BoxPlots/All/``; both are kept as they are, only the common root is cut.
_PLOT_PARTS = (
    "BoxChart/",
    "Patterns/",
    "Outliers/",
    "Symbol/",
    "Spacing/",
    "Computation/",
    "Distribution/",
    "Subgrouping/",
    "Style",
)
PLOT_PREFIXES = tuple(f"/{c}/All/{p}" for c in ("BoxPlots", "Groups") for p in _PLOT_PARTS) + (
    "/Global/",
)
METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page (doc -e P) and "
    "layer (page.active = i+1) that holds a plot of type 206: qz_box.c qz_bx_layer = the layer's "
    "format tree (FPB_ALL, FOB_ALL) leaves under /Histogram/BoxChart, /Percentile, /Distribution; "
    "qz_bx_file = every data plot's format tree leaves (box, whisker, outlier, fill, edge, "
    "spacing, quantile method, global colours)."
)


def split_plots(path: Path) -> list[dict[str, Any]]:
    """The ``#plot <i> <type>`` blocks of a ``qz_bx_file`` dump as ``{index, plot_type, tree}``."""
    plots: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if line.startswith("#plot "):
            _h, idx, ptype = line.split()[:3]
            cur = {"index": int(idx), "plot_type": int(float(ptype)), "tree": {}}
            plots.append(cur)
        elif cur is not None and "=" in line:
            key, _, val = line.partition("=")
            cur["tree"][key] = val
    return plots


def read_layer_tree(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        key, sep, val = line.partition("=")
        if sep:
            out[key] = val
    return out


def keep(tree: dict[str, str], prefixes: tuple[str, ...]) -> dict[str, str]:
    """The leaves under ``prefixes``, their keys relative to the layer root."""
    cut = {(k[len(ROOT) :] if k.startswith(ROOT) else k): v for k, v in tree.items()}
    return {k: v for k, v in cut.items() if k.startswith(prefixes)}


def read_layer(s: Any, page: str, li: int, tmp: Path) -> dict[str, Any] | None:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
    fwd = str((tmp / "tree.txt").resolve()).replace("\\", "/")
    n = int(s.ltn(f'qz_bx_file("{page}", {li}, "{fwd}", 1, 1, 0)') or 0)
    if n <= 0:
        return None
    plots = [p for p in split_plots(tmp / "tree.txt") if p["plot_type"] == BOX_PLOT_TYPE]
    if not plots:
        return None
    lfwd = str((tmp / "layer.txt").resolve()).replace("\\", "/")
    ok = s.ltn(f'qz_bx_layer("{page}", {li}, "{lfwd}", 1, 0)')
    layer = keep(read_layer_tree(tmp / "layer.txt"), LAYER_PREFIXES) if ok == 1 else {}
    for p in plots:
        p["tree"] = keep(p["tree"], PLOT_PREFIXES)
    return {"index": li, "layer": layer, "plots": plots, "n_plots": n}


def read_project(s: Any, tmp: Path) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    for name in names:
        if name.startswith("sparkline"):
            continue
        s.lt(f"win -a {name};")
        nl = int(s.ltn("page.nlayers") or 0)
        layers = [r for li in range(nl) if (r := read_layer(s, name, li, tmp))]
        if layers:
            pages.append({"name": name, "layers": layers})
    return pages


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        pages = read_project(s, tmp)
        return {"status": "ok", "pages": pages, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def totals(data: dict[str, Any]) -> dict[str, int]:
    pages = layers = plots = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            pages += 1
            layers += len(page["layers"])
            plots += sum(len(layer["plots"]) for layer in page["layers"])
    return {"pages": pages, "layers": layers, "plots": plots}


def new_session(odir: Path) -> OriginSession:
    s = start_session(odir)
    if not s.load_oc(HERE / "qz_box.c", odir / "_oc"):
        s.close()
        raise RuntimeError("qz_box.c failed to compile")
    return s


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", action="append", default=[], help="substring of the relative path")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--stop-file", type=Path, default=None, help="end the run between files")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "box_settings_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    target = odir / ("box_settings_partial.json" if partial else "box_settings.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [
        p
        for p in corpus_files(root)
        if not args.only or any(o in p.relative_to(root).as_posix() for o in args.only)
    ]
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
        target.write_text(json.dumps(data, ensure_ascii=False, indent=None), encoding="utf-8")

    session: OriginSession | None = None
    stopped = False
    try:
        for i, src in enumerate(files, 1):
            if args.stop_file is not None and args.stop_file.exists():
                print("stop file seen: ending between files", flush=True)
                stopped = True
                break
            rel = src.relative_to(root).as_posix()
            if args.resume and data.get(rel, {}).get("status") == "ok":
                continue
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
            write(False, session)
            pages = len(row.get("pages", []))
            print(f"[{i}/{len(files)}] {row['status']} {pages} box pages", flush=True)
        write(not partial and not stopped, session)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
