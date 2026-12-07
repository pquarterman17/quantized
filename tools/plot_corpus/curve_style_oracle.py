"""Read every plot's STYLE of every corpus ``.opju`` graph page FROM ORIGIN.

Wave 46 (``plain-curves`` lane). A ``line_symbol`` curve that Origin draws as a thin plain line
decoded with a symbol and no size, and thousands of squares merged into a band. This records
Origin's own answer per plot of every layer of every graph page:

* LabTalk: ``layer.plotN.color`` / ``line.width`` / ``symbol.kind`` / ``symbol.size`` and
  ``get %C -l -d -c -w -z -k -s``, the plot's data reference and X dataset;
* Origin C (``qz_curve.c``): the plot-type id and the style leaves of the plot's format tree
  (``/Global/*``: line connect, colour, style, width, symbol size, transparency; ``/Symbol/*``:
  shape, type, interior, edge width; the display-control skip leaves; the group-increment leaves),
  and whether the plot sits in a group (its tree has a ``Groups`` subtree).

Safety is ``legend_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a COPY of each
project is loaded and deleted, nothing is saved, 120 s per file, a timeout or failed Load starts a
fresh session. Output, rewritten after EVERY file (``_meta.complete`` is false until the last)::

    <out>/curve_style_oracle/curve_style.json     keyed by corpus-relative path

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/curve_style_oracle.py --out C:/Users/patri/origin_specimens_w35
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

PLOT_NUM = {
    "color": "layer.plot{i}.color",
    "line_width": "layer.plot{i}.line.width",
    "symbol_kind": "layer.plot{i}.symbol.kind",
    "symbol_size": "layer.plot{i}.symbol.size",
}
GET_OPTS = {
    "l": "connect",
    "d": "dash",
    "c": "color",
    "w": "width",
    "z": "size",
    "k": "kind",
    "s": "s",
}
METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page (doc -e P) and "
    "layer (page.active = i+1): per data plot LabTalk layer.plotN.color/line.width/symbol.kind/"
    "symbol.size and get %C -l/-d/-c/-w/-z/-k/-s, the data reference (range -w) and xof(%C); "
    "qz_curve.c: plot-type id and the style leaves of dp.GetFormat (Global, Symbol, DisplCtrl, "
    "Increment/Nested), group = the tree has a Groups subtree."
)


def read_tree_file(path: Path) -> tuple[dict[str, str], list[dict[str, Any]]]:
    """``(layer leaves, per-plot blocks)`` of a ``qz_cs_file`` dump (the layer's stack and
    waterfall leaves come first, under ``#layer``)."""
    plots: list[dict[str, Any]] = []
    layer: dict[str, str] = {}
    cur: dict[str, Any] | None = None
    in_layer = False
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if line.startswith("#layer"):
            in_layer, cur = True, None
        elif in_layer and "=" in line and not line.startswith("#plot "):
            key, _, val = line.partition("=")
            layer[key] = val
        elif line.startswith("#plot "):
            in_layer = False
            _h, idx, ptype = line.split()[:3]
            cur = {"index": int(idx), "plot_type": int(float(ptype)), "tree": {}, "group": False}
            plots.append(cur)
        elif cur is not None and "=" in line:
            key, _, val = line.partition("=")
            if "/Groups/" in key:
                cur["group"] = True
            cur["tree"][key] = val
    return layer, plots


def read_layer(s: Any, page: str, li: int, tmp: Path) -> dict[str, Any]:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
    fwd = str((tmp / "tree.txt").resolve()).replace("\\", "/")
    n = int(s.ltn(f'qz_cs_file("{page}", {li}, "{fwd}")') or 0)
    layer_tree, trees = read_tree_file(tmp / "tree.txt") if n > 0 else ({}, [])
    plots = []
    for pi in range(max(n, 0)):
        i = pi + 1
        s.lt(f"layer.plot = {i};")
        s.lt(f"range -w __rp = {i};")
        rec: dict[str, Any] = {"ref": s.lts('"%(__rp)"'), "dataset": s.lts('"%C"')}
        s.lt("%A = xof(%C);")
        rec["x_dataset"] = s.lts('"%A"')
        for key, expr in PLOT_NUM.items():
            rec[key] = s.ltn(expr.format(i=i))
        for opt, name in GET_OPTS.items():
            s.lt("double __g = -987654;")
            s.lt(f"get %C -{opt} __g;")
            v = float(s.app.LTVar("__g"))
            rec["get_" + name] = None if v == -987654 else v
        if pi < len(trees):
            rec.update(trees[pi])
        else:
            rec["tree_missing"] = True
        rec["index"] = pi
        plots.append(rec)
    return {"index": li, "plots": plots, "layer_tree": layer_tree}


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
    pages = plots = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            pages += 1
            plots += sum(len(layer["plots"]) for layer in page["layers"])
    return {"pages": pages, "plots": plots}


def project_files(root: Path, ext: str) -> list[Path]:
    """The corpus's ``.opju`` files (``corpus_files``), or its ``.opj`` ones (no skipped dirs)."""
    if ext == "opju":
        return corpus_files(root)
    skip = {"generated", "_exports"}
    return sorted(
        p for p in root.rglob("*.opj") if not (skip & set(p.relative_to(root).parts[:-1]))
    )


def new_session(odir: Path) -> OriginSession:
    s = start_session(odir)
    if not s.load_oc(HERE / "qz_oracle.c", odir / "_oc") or not s.load_oc(
        HERE / "qz_curve.c", odir / "_oc"
    ):
        s.close()
        raise RuntimeError("Origin C failed to compile")
    return s


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--ext", choices=("opju", "opj"), default="opju", help="project kind to read")
    ap.add_argument("--only", default="", help="substring filter on the relative path")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "curve_style_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    stem = "curve_style" if args.ext == "opju" else "curve_style_opj"
    target = odir / (f"{stem}_partial.json" if partial else f"{stem}.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [
        p for p in project_files(root, args.ext) if args.only in p.relative_to(root).as_posix()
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
    try:
        for i, src in enumerate(files, 1):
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
