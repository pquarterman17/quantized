"""Read the DRAWN style of every member of every plot group FROM ORIGIN (ungrouping a copy).

Wave 47 (``group-members`` lane). Origin reports a group's colour, shape and size for every one
of its members (ledger F-403: ``get %C -c``, ``layer.plotN.color`` and the format tree all say the
group's), so ``curve_style_oracle`` could not judge a member. The method here: after the layer's
grouped read-back, ``qz_curve.c:qz_cs_ungroup`` (``GraphLayer::UngroupPlots``) ungroups the
layer IN MEMORY of the loaded copy. Each plot keeps the look its group gave it, and the same
read-back (``get %C -c -d -w -z -k``, the format tree) now returns the member's own values.

The claim "ungrouping does not change what is drawn" is not assumed: with ``--prove-every K`` the
page is exported as a PNG before and after the ungroup and the pixels are compared (the count of
differing pixels goes into the record's ``proof``).

Safety is ``curve_style_oracle``'s: ``Origin.Application`` only (``OriginSession``), a COPY of each
project is loaded and deleted, NOTHING IS SAVED (the ungrouped copy is thrown away by
``NewProject``), 120 s per file, a timeout or failed Load starts a fresh session. A stop file
(``--stop-file``) ends the run between files. Output, rewritten after every file::

    <out>/group_member_oracle/group_members.json     keyed by corpus-relative path

Per layer that holds a group: ``plots`` as in ``curve_style.json`` (the grouped read-back) and, per
plot, ``member`` (the same fields after the ungroup).

    uv run --no-project --with pywin32 --with numpy --with pillow python \
        tools/plot_corpus/group_member_oracle.py --out C:/Users/patri/origin_specimens_w47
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
from curve_style_oracle import GET_OPTS, PLOT_NUM, new_session, read_tree_file  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page and layer the "
    "grouped read-back of curve_style_oracle; for a layer with a group, qz_cs_ungroup "
    "(GraphLayer::UngroupPlots, in memory, never saved) and the same read-back again, per plot "
    "under 'member'. With --prove-every K the page's PNG before and after the ungroup is compared "
    "pixel by pixel (record 'proof')."
)
PNG_WIDTH = 700


def read_plots(s: OriginSession, page: str, li: int, tmp: Path) -> tuple[dict[str, str], list[Any]]:
    """The layer's plots as ``curve_style_oracle.read_layer`` reads them (without its page and
    layer selection side effects beyond the same two commands)."""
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
    return layer_tree, plots


def png_pixels(s: OriginSession, page: str, out: Path, name: str) -> Any:
    import numpy as np
    from PIL import Image

    fwd = str(out.resolve()).replace("\\", "/")
    s.lt(f"win -a {page};")
    s.lt(
        f'expGraph type:=png filename:="{name}" path:="{fwd}" tr1.unit:=2 tr1.width:={PNG_WIDTH} '
        "overwrite:=replace;"
    )
    p = out / f"{name}.png"
    arr = np.asarray(Image.open(p).convert("RGB"), dtype=int)
    p.unlink(missing_ok=True)
    return arr


def colour_counts(arr: Any, floor: int = 3, top: int = 60) -> dict[str, int]:
    """The exact RGB values of an image with at least ``floor`` pixels, most frequent first."""
    import numpy as np

    packed = (arr[..., 0] << 16) | (arr[..., 1] << 8) | arr[..., 2]
    vals, cnts = np.unique(packed, return_counts=True)
    order = np.argsort(-cnts)[:top]
    return {f"{int(vals[i]):06X}": int(cnts[i]) for i in order if cnts[i] >= floor}


def read_page(
    s: OriginSession, name: str, tmp: Path, prove: bool
) -> dict[str, Any] | None:
    s.lt(f"win -a {name};")
    nl = int(s.ltn("page.nlayers") or 0)
    grouped = []
    for li in range(nl):
        lt, plots = read_plots(s, name, li, tmp)
        grouped.append({"index": li, "plots": plots, "layer_tree": lt})
    if not any(p["group"] for ly in grouped for p in ly["plots"]):
        return None
    proof: dict[str, Any] | None = None
    before = png_pixels(s, name, tmp, "before") if prove else None
    for ly in grouped:
        if not any(p["group"] for p in ly["plots"]):
            continue
        ly["ungroup"] = s.ltn(f'qz_cs_ungroup("{name}", {ly["index"]})')
        _lt, members = read_plots(s, name, ly["index"], tmp)
        ly["member_count"] = len(members)
        if len(members) == len(ly["plots"]):
            for plot, mem in zip(ly["plots"], members, strict=True):
                plot["member"] = {k: v for k, v in mem.items() if k not in ("index",)}
    if before is not None:
        after = png_pixels(s, name, tmp, "after")
        if after.shape == before.shape:
            diff = int((abs(after - before).sum(axis=2) > 0).sum())
            proof = {
                "pixels": int(before.shape[0] * before.shape[1]),
                "different": diff,
                "colors_before": colour_counts(before),
                "colors_after": colour_counts(after),
            }
        else:
            proof = {"shape_changed": True}
    return {"name": name, "layers": grouped, "proof": proof}


def read_project(s: OriginSession, tmp: Path, prove_every: int) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages = []
    for k, name in enumerate(names):
        if name.startswith("sparkline"):
            continue
        rec = read_page(s, name, tmp, bool(prove_every) and k % prove_every == 0)
        if rec is not None:
            pages.append(rec)
    return pages


def one_file(s: OriginSession, src: Path, tmp: Path, prove_every: int) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        pages = read_project(s, tmp, prove_every)
        return {"status": "ok", "pages": pages, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:
            s.app.NewProject()  # discards the ungrouped copy; nothing is ever saved
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true")
    ap.add_argument(
        "--prove-every", type=int, default=1, help="PNG before and after every K-th page (0: never)"
    )
    ap.add_argument("--stop-file", type=Path, default=None, help="end the run between files")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "group_member_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    target = odir / ("group_members_partial.json" if partial else "group_members.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [p for p in corpus_files(root) if args.only in p.relative_to(root).as_posix()]
    if args.limit:
        files = files[: args.limit]

    def write(complete: bool) -> None:
        meta = dict(data.get("_meta", {}))
        meta.update({"method": METHOD, "date": datetime.date.today().isoformat()})
        meta["complete"] = complete
        data["_meta"] = meta
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    session: OriginSession | None = None
    stopped = False
    try:
        for i, src in enumerate(files, 1):
            if args.stop_file is not None and args.stop_file.exists():
                stopped = True
                print("stop file found: ending between files", flush=True)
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
                    row = one_file(session, src, tmp, args.prove_every)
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
            write(False)
            print(f"[{i}/{len(files)}] {row['status']} {len(row.get('pages', []))} grouped pages "
                  f"{rel}", flush=True)
        write(not partial and not stopped)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
