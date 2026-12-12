"""Which plots of a stat layer sit on the RIGHT-hand Y, and that axis's range, read FROM ORIGIN.

Ledger F-960 to F-966. Three subcommands, all ``Origin.Application`` only (via ``OriginSession``:
one instance, killed by its exact PID; no corpus file is ever saved over):

``specimens``  builds a three-column violin page and a box page and saves every state with the
               PNG Origin draws and the read-backs (``DataPlot::GetAttachedAxis``,
               ``layer.y2.from`` / ``to``, the layer format tree): left only; plot 2 right; the
               right axis shown; made independent (``Axes/Y/IndividualRescale``); its range
               (``Axes/Y/Scale2/From`` / ``To``); then the controls (all left again with the right
               range kept, plot 1, plot 3, all three right, plot 2 again).
               Output ``<out>/stat_right_y/<kind>_<state>.opju|png`` and ``<kind>_result.json``.
``ranges``     one violin page, plot 2 on the right and the right axis independent, saved once per
               right range (``RANGES``) with ``layer.y2.from`` / ``to`` read back: the value
               tokens of F-966. Output ``<out>/stat_right_y/range_<n>.opju`` and ``ranges.json``.
``census``     loads a COPY of each corpus project and records, per graph page and layer that
               holds a box-family plot, every plot's ``(index, plot type, attached axis)`` and the
               layer's ``IndividualRescale``, left range (``Scale/From``, ``To``) and right range
               (``Scale2``). Output ``<out>/stat_right_y/census.json``.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/stat_right_y_oracle.py specimens --out C:/Users/patri/origin_specimens_w35
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from box_settings_oracle import read_layer_tree  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

BOX_PLOT_TYPE = 206
Y_NODE = "/Page/Layers/All/Axes/Y/"
SCALE_LEAVES = ("Scale/From", "Scale/To", "Scale2/From", "Scale2/To", "IndividualRescale")
TEMPLATES = {"violin": "Violin", "box": "Box"}
# (column mean, spread): the first and last sit near 0.03 to 0.04, the middle one near 0.6
COLUMNS = ((0.03, 0.008), (0.6, 0.1), (0.04, 0.01))


def fwd(p: Path) -> str:
    return str(p.resolve()).replace("\\", "/")


def new_session(out: Path) -> OriginSession:
    s = OriginSession(out / "origin.pid").start()
    for name, sub in (("qz_box.c", "_oc"), ("qz_w27.c", "_oc2"), ("qz_ry.c", "_oc3")):
        if not s.load_oc(HERE / name, out / sub):
            s.close()
            raise RuntimeError(f"{name} failed to compile")
    return s


def axes_leaves(layer_file: Path) -> dict[str, str]:
    tree = read_layer_tree(layer_file)
    return {
        k[len(Y_NODE) :]: v
        for k, v in tree.items()
        if k.startswith(Y_NODE) and k[len(Y_NODE) :] in SCALE_LEAVES
    }


def read_plots(s: Any, page: str, li: int, tmp: Path) -> list[dict[str, int]]:
    f = tmp / "plots.txt"
    n = int(s.ltn(f'qz_ry_layer("{page}", {li}, "{fwd(f)}")') or 0)
    rows = [list(map(int, line.split())) for line in f.read_text().splitlines() if line.strip()]
    return [{"index": a, "plot_type": b, "attached": c} for a, b, c in rows[:n]]


def census_project(s: Any, tmp: Path) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    pages: list[dict[str, Any]] = []
    for name in [n for n in str(s.app.LTStr("__acc$")).split("|") if n]:
        s.lt(f"win -a {name};")
        layers = []
        for li in range(int(s.ltn("page.nlayers") or 0)):
            plots = read_plots(s, name, li, tmp)
            if not any(p["plot_type"] == BOX_PLOT_TYPE for p in plots):
                continue
            s.lt(f"win -a {name}; page.active = {li + 1}; layer -c;")
            lf = tmp / "layer.txt"
            s.ltn(f'qz_bx_layer("{name}", {li}, "{fwd(lf)}", 1, 0)')
            layers.append({"index": li, "plots": plots, "axes": axes_leaves(lf)})
        if layers:
            pages.append({"name": name, "layers": layers})
    return pages


def census_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        return {"status": "ok", "pages": census_project(s, tmp)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def run_census(args: argparse.Namespace) -> int:
    out = args.out / "stat_right_y"
    tmp = out / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    root = args.corpus or find_corpus()
    only = list(args.only)
    if args.only_file:
        only += [ln.strip() for ln in args.only_file.read_text().splitlines() if ln.strip()]
    files = [
        p
        for p in corpus_files(root)
        if not only or any(o in p.relative_to(root).as_posix() for o in only)
    ]
    data: dict[str, Any] = {}
    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(out)
                with session.deadline(args.deadline):
                    row = census_file(session, src, tmp)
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
            (out / "census.json").write_text(json.dumps(data), encoding="utf-8")
            pages = len(row.get("pages", []))
            print(f"[{i}/{len(files)}] {row['status']} {pages} box pages", flush=True)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


RANGES = (
    (0.0, 1.0),
    (0.0, 10.0),
    (0.0, 100.0),
    (1.0, 5.0),
    (-5.0, 5.0),
    (0.2, 0.7),
    (0.001, 0.002),
    (1000.0, 5000.0),
    (0.5, 2.5),
    (-0.1, 0.9),
    (2.0, 3.5),
    (0.01, 0.07),
    (10.0, 200.0),
    (-1.0, 1.0),
    (0.25, 0.75),
    (3.0, 17.0),
    (0.0, 0.5),
    (0.3, 0.6),
    # F-970: huge, tiny, both negative, and the left range itself (the auto -0.1 to 1.0)
    (1e12, 5e12),
    (-1e-12, 1e-12),
    (-100.0, -10.0),
    (-0.1, 1.0),
)


# ---- specimens ----------------------------------------------------------------------------------


def read_state(s: Any, out: Path, kind: str, page: str, tag: str) -> dict[str, Any]:
    plots = read_plots(s, page, 0, out)
    lf = out / f"{kind}_{tag}_layer.txt"
    s.ltn(f'qz_bx_layer("{page}", 0, "{fwd(lf)}", 1, 0)')
    s.lt(f"win -a {page}; page.active = 1;")
    names = ("layer.y.from", "layer.y.to", "layer.y2.from", "layer.y2.to", "layer.y2.showAxes")
    lt = {q: s.ltn(q) for q in names}
    tree = read_layer_tree(lf)
    shown = {
        k[len(Y_NODE) :]: v
        for k, v in tree.items()
        if k.startswith(Y_NODE) and any(w in k for w in ("Titles/", "Labels/", "Ticks/"))
    }
    return {"plots": plots, "labtalk": lt, "axes": axes_leaves(lf), "shown": shown}


def save_state(s: Any, out: Path, kind: str, page: str, tag: str) -> bool:
    s.lt(f"win -a {page};")
    s.lt(
        f'expGraph type:=png path:="{fwd(out)}" filename:="{kind}_{tag}" overwrite:=replace '
        "tr1.unit:=2 tr1.width:=900;"
    )
    return bool(s.app.Save(str((out / f"{kind}_{tag}.opju").resolve())))


def specimen_kind(out: Path, kind: str, template: str) -> None:
    res: dict[str, Any] = {}
    s = new_session(out)
    try:
        s.app.NewProject()
        page = build_page(s, template)

        def attach(vals: list[int]) -> None:
            for i, v in enumerate(vals):
                s.ltn(f'qz_ry_set("{page}", 0, {i}, {v})')

        def node(path: str, v: float) -> None:
            s.ltn(f'qz_w27_apply("{page}", 0, -1, "{path}", {v}, 0)')

        def step(tag: str) -> None:
            res[tag] = read_state(s, out, kind, page, tag)
            res[tag]["saved"] = save_state(s, out, kind, page, tag)
            print(kind, tag, [p["attached"] for p in res[tag]["plots"]], flush=True)

        step("s0_left")
        attach([0, 1, 0])
        step("s1_p2right")
        for show in ("Labels/RightLabels", "Ticks/RightTicks", "Titles/RightTitle"):
            node(f"Axes/Y/{show}/Show", 1)
        step("s1b_right_axis_shown")
        node("Axes/Y/IndividualRescale", 1)
        step("s2_independent")
        node("Axes/Y/Scale2/From", 0.2)
        node("Axes/Y/Scale2/To", 0.7)
        s.lt("layer.y.from = 0; layer.y.to = 0.06;")
        step("s3_ranges")
        for tag, vals in (
            ("c1_allleft_range_kept", [0, 0, 0]),
            ("c2_p1right", [1, 0, 0]),
            ("c3_p3right", [0, 0, 1]),
            ("c4_allright", [1, 1, 1]),
            ("c5_p2right_again", [0, 1, 0]),
        ):
            attach(vals)
            step(tag)
        s.app.NewProject()
    finally:
        s.close()
    (out / f"{kind}_result.json").write_text(json.dumps(res, indent=1), encoding="utf-8")


def build_page(s: Any, template: str) -> str:
    """A worksheet of three Y columns and the stat page ``template`` plotted from it."""
    rng = np.random.default_rng(7)
    s.lt('newbook name:="RY" sheet:=1 option:=lsname;')
    book = s.lts('"%H"')
    s.lt("wks.ncols = 3;")
    for ci, (mu, sd) in enumerate(COLUMNS, 1):
        s.lt(f"wks.col{ci}.type = 1;")
        col = [[float(v)] for v in np.round(rng.normal(mu, sd, 40), 5)]
        s.app.PutWorksheet(f"[{book}]1", col, 0, ci - 1)
    s.lt(f"win -a {book}; worksheet -s 1 0 3 0; worksheet -p 206 {template};")
    s.lt('string __g$ = ""; doc -e G { __g$ = "%(__g$)%H;"; }')
    page = s.lts("__g$").split(";")[0]
    s.lt(f"win -a {page}; page.active = 1;")
    return page


def run_specimens(args: argparse.Namespace) -> int:
    out = args.out / "stat_right_y"
    out.mkdir(parents=True, exist_ok=True)
    for kind, template in TEMPLATES.items():
        specimen_kind(out, kind, template)
    return 0


def run_ranges(args: argparse.Namespace) -> int:
    out = args.out / "stat_right_y"
    out.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, Any]] = []
    s = new_session(out)
    try:
        s.app.NewProject()
        page = build_page(s, "Violin")
        s.ltn(f'qz_ry_set("{page}", 0, 1, 1)')
        for show in ("Labels/RightLabels", "Ticks/RightTicks", "Titles/RightTitle"):
            s.ltn(f'qz_w27_apply("{page}", 0, -1, "Axes/Y/{show}/Show", 1, 0)')
        s.ltn(f'qz_w27_apply("{page}", 0, -1, "Axes/Y/IndividualRescale", 1, 0)')
        lf = out / "ranges_layer.txt"
        for n, (lo, hi) in enumerate(RANGES):
            # the layer's tree is read between the writes: the right range only takes after a read
            s.ltn(f'qz_bx_layer("{page}", 0, "{fwd(lf)}", 1, 0)')
            s.ltn(f'qz_w27_apply("{page}", 0, -1, "Axes/Y/Scale2/From", {lo!r}, 0)')
            s.ltn(f'qz_bx_layer("{page}", 0, "{fwd(lf)}", 1, 0)')
            s.ltn(f'qz_w27_apply("{page}", 0, -1, "Axes/Y/Scale2/To", {hi!r}, 0)')
            s.lt(f"win -a {page}; page.active = 1;")
            row = {
                "n": n,
                "set": [lo, hi],
                "y2": [s.ltn("layer.y2.from"), s.ltn("layer.y2.to")],
                "y": [s.ltn("layer.y.from"), s.ltn("layer.y.to")],
                "saved": bool(s.app.Save(str((out / f"range_{n}.opju").resolve()))),
            }
            rows.append(row)
            print(row, flush=True)
        s.app.NewProject()
    finally:
        s.close()
    (out / "ranges.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("specimens")
    sp.add_argument("--out", type=Path, required=True)
    rg = sub.add_parser("ranges")
    rg.add_argument("--out", type=Path, required=True)
    ce = sub.add_parser("census")
    ce.add_argument("--out", type=Path, required=True)
    ce.add_argument("--corpus", type=Path, default=None)
    ce.add_argument("--only", action="append", default=[], help="substring of the relative path")
    ce.add_argument("--only-file", type=Path, default=None, help="one substring per line")
    ce.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    if args.cmd == "ranges":
        return run_ranges(args)
    return run_specimens(args) if args.cmd == "specimens" else run_census(args)


if __name__ == "__main__":
    raise SystemExit(main())
