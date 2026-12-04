"""What Origin calls things: one small specimen per question (wave 52, ``origin-names`` lane).

One owned ``Origin.Application`` instance (``origin_session.OriginSession``). Every question
builds a
NEW graph of our own with LabTalk, lets Origin export it as a PNG and reads the value back; nothing
is loaded from the corpus and nothing is committed (output goes under ``--out``, default
``C:/Users/patri/origin_specimens_w52``, refused inside the repo or ``test-data``).

    uv run --no-project --with pywin32 --with numpy --with pillow python \
        tools/plot_corpus/names_w52.py <question> [--out DIR]

Questions: ``kinds`` (C14 symbol shape), ``interiors`` (C16), ``edges`` (C20 edge thickness),
``scales`` (P4/P5), ``dashes`` (C4), ``textsym`` (C22 / C51 tree names). Each writes
``<out>/<question>/readback.json`` and PNGs.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52_measure import (  # noqa: E402
    best_fit,
    drop_measure,
    frame_center,
    measure_symbol,
    runs_on_line,
    sheet,
    sheet_full,
    y_positions,
)
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path("C:/Users/patri/origin_specimens_w52")
GREY, BLACK = 20, 1  # Origin colour list indices (gray, black)


def fwd(p: Path) -> str:
    return str(p.resolve()).replace("\\", "/")


def start(out: Path) -> OriginSession:
    s = OriginSession(out / "origin.pid").start()
    if not s.load_oc(HERE / "qz_names.c", out / "_oc"):
        s.close()
        raise RuntimeError("qz_names.c failed to compile")
    return s


def make_graph(
    s: OriginSession, xs: list[float], ys: list[float], ncurves: int = 1, kind: str = "scatter"
) -> str:
    """A fresh ``Specimen`` book with X and ``ncurves`` Y columns (the same ``ys``), plotted as one
    UNGROUPED layer (a grouped plot takes its look from the group's lists, not from ``set``)."""
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {ncurves + 1};")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in xs], 0, 0)
    s.lt("wks.col1.type = 4;")
    for c in range(ncurves):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in ys], 0, c + 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 {ncurves + 1} 0;")
    s.lt(f"worksheet -p 202 {kind};")
    page = s.lts('"%H"')
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    if s.ltn(f'qz_nm_ungroup("{page}", 0)') not in (0, 1):
        raise RuntimeError("ungroup failed")
    return page


def bare(s: OriginSession, x: tuple[float, float], y: tuple[float, float]) -> None:
    """Fixed ranges, no legend, no axes: only the data is left on a white page."""
    s.lt(f"layer.x.from = {x[0]}; layer.x.to = {x[1]}; layer.y.from = {y[0]}; layer.y.to = {y[1]};")
    s.lt("legend -d;")
    s.lt("layer.x.showAxes = 0; layer.y.showAxes = 0;")


def export(s: OriginSession, page: str, dest: Path, name: str, width_px: int) -> bool:
    s.lt(f"win -a {page};")
    dest.mkdir(parents=True, exist_ok=True)
    s.lt(
        f'expGraph type:=png path:="{fwd(dest)}" filename:="{name}" overwrite:=replace '
        f"tr1.unit:=2 tr1.width:={width_px};"
    )
    return (dest / f"{name}.png").exists()


def tree(s: OriginSession, page: str, ip: int, key: str, dest: Path) -> dict[str, str]:
    """Leaves of plot ``ip``'s format tree whose path contains ``key``."""
    f = dest / "_tree.txt"
    if s.ltn(f'qz_nm_dump("{page}", 0, {ip}, "{key}", "{fwd(f)}")') != 1:
        return {}
    out: dict[str, str] = {}
    for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
        k, _, v = line.partition("=")
        out[k] = v
    return out


def styled(s: OriginSession) -> None:
    """Size 20, black edge, grey fill on the active plot."""
    s.lt(f"set %C -z 20; set %C -cse {BLACK}; set %C -csf {GREY};")


# -- questions ------------------------------------------------------------------------------


def q_kinds(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    d = out / "kinds"
    page = make_graph(s, [1.0], [1.0])
    bare(s, (0, 2), (0, 2))
    rows: dict[str, Any] = {}
    for n in range(args.kmin, args.kmax + 1):
        s.lt("layer.plot = 1;")
        s.lt(f"set %C -k {n};")
        styled(s)
        ok = export(s, page, d, f"k{n:03d}", 600)
        t = tree(s, page, 0, "/Symbol/", d)
        rows[str(n)] = {
            "png": ok,
            "symbol_kind": s.ltn("layer.plot1.symbol.kind"),
            "get_k": s.ltn("0"),
            "type": t.get("/Page/Layers/All/Curves/All/Symbol/Type"),
            "edge_width": t.get("/Page/Layers/All/Curves/All/Symbol/EdgeWidth"),
        }
        print(n, rows[str(n)], flush=True)
    ks = list(range(args.kmin, args.kmax + 1))
    for part, lo in enumerate(range(0, len(ks), 60)):
        items = [(f"kind {n}", d / f"k{n:03d}.png") for n in ks[lo : lo + 60]]
        sheet(items, d / f"sheet_kinds_{part}.png", cols=10)
    return rows


def page_px(s: OriginSession, dpi: int = 600) -> tuple[int, float]:
    """Export width in pixels for ``dpi`` and the points one pixel stands for."""
    inch = (s.ltn("page.width") or 0) / (s.ltn("page.resx") or 600)
    width = int(round(inch * dpi))
    return width, inch * 72.0 / width


def q_interiors(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    d = out / "interiors"
    rows: dict[str, Any] = {}
    items: list[tuple[str, Path]] = []
    for kind, kname in ((1, "square"), (2, "circle")):
        page = make_graph(s, [1.0], [1.0])
        bare(s, (0, 2), (0, 2))
        s.lt("layer.plot = 1;")
        s.lt(f"set %C -k {kind};")
        styled(s)
        for n in range(0, 13):
            r = s.lt(f"set %C -kf {n};")
            name = f"{kname}_kf{n:02d}"
            export(s, page, d, name, 600)
            t = tree(s, page, 0, "/Symbol/", d)
            rows[name] = {
                "accepted": r,
                "type": t.get("/Page/Layers/All/Curves/All/Symbol/Type"),
                "outline": t.get("/Page/Layers/All/Curves/All/Symbol/Outline"),
            }
            items.append((f"{kname} kf {n}", d / f"{name}.png"))
            print(name, rows[name], flush=True)
    sheet(items, d / "sheet_interiors.png", cols=13, half=30, zoom=2)
    return rows


def q_edges(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    d = out / "edges"
    rows: dict[str, Any] = {}
    items: list[tuple[str, Path]] = []
    page = make_graph(s, [1.0], [1.0])
    bare(s, (0, 2), (0, 2))
    width, ppp = page_px(s)
    for size in (3, 9, 20):
        for kh in (0, 5, 10, 20, 30, 40, 60, 100, 255):
            s.lt("layer.plot = 1;")
            s.lt(
                f"set %C -k 1; set %C -z {size}; set %C -cse {BLACK}; "
                f"set %C -csf {GREY}; set %C -kf 1;"
            )
            s.lt(f"set %C -kh {kh};")
            name = f"s{size:02d}_kh{kh:03d}"
            export(s, page, d, name, width)
            t = tree(s, page, 0, "/Symbol/", d)
            m = measure_symbol(d / f"{name}.png", ppp)
            m["tree_edge_width"] = t.get("/Page/Layers/All/Curves/All/Symbol/EdgeWidth")
            m["size_readback"] = s.ltn("layer.plot1.symbol.size")
            rows[name] = m
            items.append((f"size {size} kh {kh}", d / f"{name}.png"))
            print(name, m, flush=True)
    rows["_meta"] = {"export_px": width, "pt_per_px": ppp}
    sheet(items, d / "sheet_edges.png", cols=9, half=30, zoom=2)
    return rows


SCALE_YS = [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99]


def q_scales(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    d = out / "scales"
    rows: dict[str, Any] = {}
    sets = {
        "frac": ([0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99], (0.005, 0.995)),
        "pct": ([1.0, 5.0, 10.0, 25.0, 50.0, 75.0, 90.0, 95.0, 99.0], (0.5, 99.5)),
    }
    for sname, (ys, (lo, hi)) in sets.items():
        items: list[tuple[str, Path]] = []
        n = len(ys)
        for code in range(0, 14):
            page = make_graph(s, [float(i) for i in range(1, n + 1)], ys)
            s.lt("layer.plot = 1; set %C -k 2; set %C -z 14; set %C -c 1; set %C -kf 0;")
            s.lt(f"layer.x.from = 0; layer.x.to = {n + 1};")
            s.lt(f"layer.y.from = {lo}; layer.y.to = {hi};")
            ok = s.lt(f"layer.y.type = {code};")
            row: dict[str, Any] = {"accepted": ok, "type": s.ltn("layer.y.type")}
            for f in ("from", "to", "inc"):
                row[f] = s.ltn(f"layer.y.{f}")
            s.lt("legend -d;")
            png = d / f"{sname}_y{code:02d}.png"
            export(s, page, d, png.stem, 700)
            row["positions"] = y_positions(png, n)
            row["fit_max_err"] = best_fit(ys, row["positions"], row["from"], row["to"])
            rows[f"{sname}_{code}"] = row
            print(
                sname,
                code,
                list(row["fit_max_err"].items())[:3],
                row["from"],
                row["to"],
                flush=True,
            )
            items.append((f"{sname}: layer.y.type = {code}", png))
        for part, lo_i in enumerate(range(0, len(items), 6)):
            sheet_full(items[lo_i : lo_i + 6], d / f"sheet_scales_{sname}_{part}.png")
    return rows


def q_dashes(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    from PIL import Image, ImageDraw

    d = out / "dashes"
    rows: dict[str, Any] = {}
    page = make_graph(s, [0.0, 10.0], [1.0, 1.0], kind="line")
    s.lt("layer.x.from = -1; layer.x.to = 11; layer.y.from = 0; layer.y.to = 2; legend -d;")
    width, ppp = page_px(s)
    strips: dict[float, list[tuple[str, Any]]] = {}
    for lw in (1.0, 2.0, 4.0):
        for code in range(0, 13):
            s.lt("layer.plot = 1;")
            s.lt(f"set %C -c 1; layer.plot1.line.width = {lw};")
            r = s.lt(f"set %C -d {code};")
            name = f"w{lw:g}_d{code:02d}"
            export(s, page, d, name, width)
            t = tree(s, page, 0, "/Global/", d)
            row = runs_on_line(d / f"{name}.png", ppp)
            row.update(
                accepted=r,
                width_readback=s.ltn("layer.plot1.line.width"),
                tree_style=t.get("/Global/PlotLineStyle"),
                tree_width=t.get("/Global/PlotLineWidth"),
            )
            rows[name] = row
            print(name, row, flush=True)
            im = Image.open(d / f"{name}.png").convert("L")
            cx, cy = frame_center(im)
            strips.setdefault(lw, []).append(
                (f"d={code}", im.crop((cx - 1000, cy - 30, cx + 1000, cy + 30)))
            )
    rows["_meta"] = {"export_px": width, "pt_per_px": ppp}
    for lw, lst in strips.items():
        img = Image.new("L", (2000, 62 * len(lst)), 255)
        dr = ImageDraw.Draw(img)
        for i, (lab, im) in enumerate(lst):
            img.paste(im, (0, i * 62))
            dr.text((4, i * 62 + 2), lab, fill=0)
        img.save(d / f"sheet_dashes_w{lw:g}.png")
    return rows


def q_textsym(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    d = out / "textsym"
    rows: dict[str, Any] = {}
    items: list[tuple[str, Path]] = []
    page = make_graph(s, [1.0], [1.0])
    bare(s, (0, 2), (0, 2))
    width, ppp = page_px(s)
    s.lt("layer.plot = 1; set %C -k 2; set %C -z 24;")
    # text symbols: `-ka <character code>` (a quoted string is ignored), font `-kn`, italic `-ki`
    for name, cmds in {
        "ka66_B": ["set %C -ka 66;"],
        "ka81_Q": ["set %C -ka 81;"],
        "ka97_a": ["set %C -ka 97;"],
        "ka945_low_byte": ["set %C -ka 945;"],
        "ka90_italic": ["set %C -ka 90; set %C -ki 1;"],
        "ka90_kn_Times": ["set %C -ki 0; set %C -kn Times New Roman;"],
        "ka_string_Q": ['set %C -k 2; set %C -ka "Q";'],
        "kind12_upper": ["set %C -k 12;"],
    }.items():
        res = [s.lt(c) for c in cmds]
        export(s, page, d, name, 600)
        t = tree(s, page, 0, "/Symbol/", d)
        rows[name] = {
            "ok": res,
            "kind": s.ltn("layer.plot1.symbol.kind"),
            "tree": {
                k.split("/Symbol/")[-1]: v
                for k, v in t.items()
                if k.endswith(("Type", "Character", "Face", "Italic", "Shape"))
            },
        }
        items.append((name, d / f"{name}.png"))
        print(name, rows[name], flush=True)
    sheet(items, d / "sheet_textsym.png", cols=8, half=40, zoom=2)
    # drop lines: vertical, width and style codes
    page = make_graph(s, [1.0], [1.0])
    bare(s, (0, 2), (0, 2))
    s.lt("layer.plot = 1; set %C -k 2; set %C -z 12; set %C -c 1; set %C -lv 1;")
    dtree = tree(s, page, 0, "DropLines", d)
    rows["_droplines_tree_default"] = {k.split("DropLines")[-1]: v for k, v in dtree.items()}
    for lvw in (0.5, 1, 2, 5, 10, 20, 50):
        r = s.lt(f"set %C -lvw {lvw};")
        name = f"drop_lvw{lvw}"
        export(s, page, d, name, width)
        m = drop_measure(d / f"{name}.png", ppp)
        m["ok"] = r
        m["tree"] = {
            k.split("DropLines")[-1]: v
            for k, v in tree(s, page, 0, "DropLines/Vertical", d).items()
        }
        rows[name] = m
        print(name, m, flush=True)
    s.lt("set %C -lvw 2;")
    for lvs in range(0, 9):
        r = s.lt(f"set %C -lvs {lvs};")
        name = f"drop_lvs{lvs}"
        export(s, page, d, name, width)
        m = drop_measure(d / f"{name}.png", ppp)
        m["ok"] = r
        m["tree_style"] = {
            k.split("DropLines")[-1]: v
            for k, v in tree(s, page, 0, "DropLines/Vertical", d).items()
            if "tyle" in k
        }
        rows[name] = m
        print(name, m, flush=True)
    rows["_meta"] = {"export_px": width, "pt_per_px": ppp}
    return rows


NUM_VARIANTS: dict[str, list[str]] = {
    "ctl": [],
    "dec1000": ["wks.col2.subformat = 1;"],
    "sci": ["wks.col2.subformat = 2;"],
    "eng": ["wks.col2.subformat = 3;"],
    "sep": ["wks.col2.subformat = 4;"],
    "sub5": ["wks.col2.subformat = 5;"],
    "sci_d2": ["wks.col2.subformat = 2; wks.col2.digits = 2;"],
    "dec_d2": ["wks.col2.subformat = 1; wks.col2.digits = 2;"],
    "dec_sig4": ["wks.col2.subformat = 1; wks.col2.digitMode = 1; wks.col2.digits = 4;"],
    "text": ["wks.col2.format = 1;"],
}
for _n in (0, 1, 3, 5, 8):
    NUM_VARIANTS[f"places{_n}"] = [f"wks.col2.digitMode = 2; wks.col2.digits = {_n};"]
for _n in (1, 3, 6, 8, 10):
    NUM_VARIANTS[f"sig{_n}"] = [f"wks.col2.digitMode = 1; wks.col2.digits = {_n};"]


def q_numfmt(s: OriginSession, out: Path, args: argparse.Namespace) -> dict[str, Any]:
    """One workbook per variant, identical but for column B's number format, saved as .opju."""
    d = out / "numfmt"
    d.mkdir(parents=True, exist_ok=True)
    rows: dict[str, Any] = {}
    values = [12345.6789, 0.000123456, 1234567.891, -42.5, 7.0]
    for name, cmds in NUM_VARIANTS.items():
        s.app.NewProject()
        s.lt('newbook name:="Fmt" sheet:=1 option:=lsname;')
        short = s.lts('"%H"')
        s.lt("wks.ncols = 3; wks.col1.type = 4;")
        s.app.PutWorksheet(f"[{short}]1", [[float(i)] for i in range(1, 6)], 0, 0)
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in values], 0, 1)
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in values], 0, 2)
        res = [s.lt(c) for c in cmds]
        row: dict[str, Any] = {"cmds": cmds, "ok": res}
        for f in ("format", "subformat", "digits", "digitMode"):
            row[f] = s.ltn(f"wks.col2.{f}")
        row["shown"] = [s.lts(f"col(2)[{i}]$") for i in range(1, 6)]
        row["colC_format"] = s.ltn("wks.col3.format")
        row["colC_subformat"] = s.ltn("wks.col3.subformat")
        row["saved"] = bool(s.app.Save(str((d / f"{name}.opju").resolve())))
        rows[name] = row
        print(name, row, flush=True)
    return rows


QUESTIONS = {
    "kinds": q_kinds,
    "interiors": q_interiors,
    "edges": q_edges,
    "scales": q_scales,
    "dashes": q_dashes,
    "textsym": q_textsym,
    "numfmt": q_numfmt,
}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("question", choices=sorted(QUESTIONS))
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--deadline", type=float, default=900.0)
    ap.add_argument("--kmin", type=int, default=0)
    ap.add_argument("--kmax", type=int, default=110)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    s = start(args.out)
    try:
        print("origin pid", s.owned.pid if s.owned else "?", flush=True)
        with s.deadline(args.deadline):
            rows = QUESTIONS[args.question](s, args.out, args)
        qdir = args.out / args.question
        qdir.mkdir(parents=True, exist_ok=True)
        (qdir / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
        print("origin version", s.ltn("@V"))
    finally:
        s.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
