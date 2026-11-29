"""Build Origin specimens of the plot types the decoder has no branch for.

Wave 25 (``origin-specimens`` lane). For each of the 11 types listed in
``RECIPES`` this builds a small known-data worksheet (or matrix) in an owned
``Origin.Application`` instance, runs Origin's OWN menu recipe for the type
(``Plot.ogs`` / ``Plot3D.ogs`` of Origin 2026b), reads the built graph back
(plot type via ``qz_oracle.c``, datasets via ``%Z``), and writes

    <out>/<type>/specimen.opju   app.Save (Student writes .opju only)
    <out>/<type>/specimen.png    expGraph
    <out>/<type>/oracle.json     what Origin reports (or the refusal + error)
    <out>/manifest.json          one status row per type

A recipe that fails is recorded with the error, never skipped. Process safety
is ``origin_session``'s: it dispatches ``Origin.Application`` (never
``ApplicationSI``), refuses to start beside another Origin, and kills only the
exact PID it recorded. Run under the shared COM lock::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/missing_type_specimens.py --out <dir outside the repo>
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_oracle import read_graph  # noqa: E402
from origin_session import OriginSession  # noqa: E402

DEFAULT_TIMEOUT = 60.0


@dataclass(frozen=True)
class Recipe:
    name: str  # directory name
    template: str  # Origin template named by the menu recipe
    shape: str  # data builder key (``_DATA``)
    # Alternative LabTalk command lists; the first that makes a graph wins.
    attempts: tuple[tuple[str, ...], ...]
    note: str = ""


RECIPES: tuple[Recipe, ...] = (
    Recipe(
        "cdf",
        "CDF",
        "dist1",
        (("plot_cdf irng:=[{book}]1!(2) plot:=emp dest:=graph;",),),
        "Plot.ogs [CDF] runs `run -xf plot_cdf -d`; -d opens the dialog and hangs over COM, "
        "so the XF is called with explicit arguments",
    ),
    Recipe(
        "marginal",
        "Marginal_Scatter",
        "xy",
        (("plot_marginal iy:=[{book}]1!(1:2);",),),
        "Plot.ogs [Marginal] runs `run -xf plot_marginal -d`; called with explicit arguments",
    ),
    Recipe(
        "ridgeline",
        "Ridgeline",
        "ridge",
        (("worksheet -p 121 ridgeline;",),),
        "Plot.ogs [RidgelineChar]: worksheet -p 121 ridgeline",
    ),
    Recipe(
        "half_violin",
        "HalfViolin",
        "dist2",
        (("worksheet -p 206 HalfViolin;",),),
        "Plot.ogs [HalfViolin]: ViolinPlotImp 206 HalfViolin",
    ),
    Recipe(
        "split_violin",
        "ViolinSplit",
        "dist2",
        (
            ("worksheet -p 263 ViolinSplit;",),
            ("worksheet -p 206 ViolinSplit;",),
            ("worksheet -pk 263 ViolinSplit;",),
        ),
        "Plot.ogs [SplitViolin]: ViolinPlotImp 263 ViolinSplit",
    ),
    Recipe(
        "paired",
        "BeforeAfter",
        "dist2",
        (("worksheet -p 206 BeforeAfter;",),),
        "Plot.ogs [BeforeAfter]: general 206 BeforeAfter",
    ),
    Recipe(
        "lollipop",
        "Lollipop",
        "cat",
        (("worksheet -p 201 Lollipop;",),),
        "PlotPopup/Resource.xml: lt_cmd ',general,201 Lollipop 0'",
    ),
    Recipe(
        "stacked_histogram",
        "HistStacked",
        "dist2",
        (("worksheet -pk 219 HistStacked;",),),
        "Plot.ogs [HistStacked]: worksheet -pk 219 HistStacked",
    ),
    Recipe(
        "polar_map",
        "PolarheatmapMat",
        "matrix",
        (("worksheet -p 105 PolarheatmapMat;",),),
        "Plot3D.ogs [PolarHeatmap]: GenericHeatMap PolarheatmapMat 105",
    ),
    Recipe(
        "ternary_map",
        "TernaryContour",
        "ternary4",
        (("worksheet -p 185 TernaryContour;",),),
        "Plot.ogs [TernaryContourPlot]: worksheet -p 185 TernaryContour",
    ),
    Recipe(
        "pareto",
        "ParetoRaw",
        "labels",
        (
            ("plot_paretoraw irng:=[{book}]1!(1) dest:=graph;",),
            ("plot_paretobin datarng:=[{book}]1!(1) countrng:=[{book}]1!(2);",),
        ),
        "Plot.ogs [ParetoChartRawData] / [ParetoChartBinnedData]",
    ),
    Recipe(
        "qq",
        "QQ",
        "dist1",
        (("plot_prob irng:=[{book}]1!(2) option:=1 dest:=graph;",),),
        "Plot.ogs runs `run -xf plot_prob option:=1 -d`; called with explicit arguments",
    ),
)

# ---- planted data (seeded, so the same bytes every run) -------------------


def _rng() -> np.random.Generator:
    return np.random.default_rng(25)


def data_dist1() -> list[list[Any]]:
    return [list(np.arange(1.0, 41.0)), list(np.round(_rng().normal(10, 2, 40), 4))]


def data_dist2() -> list[list[Any]]:
    r = _rng()
    return [
        list(np.arange(1.0, 41.0)),
        list(np.round(r.normal(10, 2, 40), 4)),
        list(np.round(r.normal(13, 3, 40), 4)),
    ]


def data_xy() -> list[list[Any]]:
    r = _rng()
    x = np.round(r.normal(0, 1, 60), 4)
    return [list(x), list(np.round(0.6 * x + r.normal(0, 0.8, 60), 4))]


def data_ridge() -> list[list[Any]]:
    x = np.linspace(0.0, 10.0, 41)
    cols: list[list[Any]] = [list(x)]
    for mu in (3.0, 5.0, 7.0):
        cols.append(list(np.round(np.exp(-0.5 * ((x - mu) / 1.2) ** 2), 5)))
    return cols


def data_cat() -> list[list[Any]]:
    return [["alpha", "beta", "gamma", "delta", "eps"], [42.0, 27.0, 15.0, 9.0, 4.0]]


def data_labels() -> list[list[Any]]:
    """Raw category labels, repeated by their count (Pareto of raw data)."""
    labels = ["alpha"] * 42 + ["beta"] * 27 + ["gamma"] * 15 + ["delta"] * 9 + ["eps"] * 4
    return [labels]


def data_ternary4() -> list[list[Any]]:
    r = _rng()
    p = r.dirichlet([2, 3, 4], 40)
    val = np.round(p[:, 0] * 2 + p[:, 1], 4)
    return [
        list(np.round(p[:, 0], 5)),
        list(np.round(p[:, 1], 5)),
        list(np.round(p[:, 2], 5)),
        list(val),
    ]


# (builder, designations by LabTalk wks.col.type: 1 Y, 4 X, 6 Z)
_DATA: dict[str, tuple[Any, tuple[int, ...]]] = {
    "dist1": (data_dist1, (4, 1)),
    "dist2": (data_dist2, (4, 1, 1)),
    "xy": (data_xy, (4, 1)),
    "ridge": (data_ridge, (4, 1, 1, 1)),
    "cat": (data_cat, (4, 1)),
    "labels": (data_labels, (1,)),
    "ternary4": (data_ternary4, (4, 1, 6, 6)),
}


_Y_ONLY = frozenset({"dist2", "ridge"})


def _q(text: str) -> str:
    return f'"{text}"'


def build_sheet(s: OriginSession, shape: str) -> str:
    builder, desig = _DATA[shape]
    cols = builder()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {len(cols)};")
    for ci, (col, d) in enumerate(zip(cols, desig, strict=True), start=1):
        if isinstance(col[0], str):
            s.lt(f"wks.col{ci}.format = 2;")
        s.lt(f"wks.col{ci}.type = {d};")
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, ci - 1)
    # Distribution / ridge recipes plot the SELECTED columns, so the X column
    # (a row index) must stay out of the selection or it becomes a data series.
    first = 2 if shape in _Y_ONLY else 1
    s.lt(f"win -a {short}; worksheet -s {first} 0 {len(cols)} 0;")
    return short


def build_matrix(s: OriginSession) -> str:
    rows, cols = 24, 36  # r (rows) by theta (cols)
    s.lt('newbook name:="SpecimenM" mat:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"mdim cols:={cols} rows:={rows} x1:=0 x2:=350 y1:=0 y2:=10;")
    th = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    rr = np.linspace(0, 1, rows)
    z = np.round(np.outer(rr, 1 + np.cos(th)), 5)
    s.app.PutMatrix(f"[{short}]1", [[float(v) for v in row] for row in z])
    s.lt(f"win -a {short};")
    return short


def graph_exists(s: OriginSession, page: str) -> bool:
    return bool(page) and s.ltn(f"exist({page}, 3)") == 3


def graph_pages(s: OriginSession) -> list[str]:
    """Short names of every graph window in the project."""
    s.lt('string __g$ = "";')
    s.lt('doc -e G { __g$ = "%(__g$)%H;"; }')
    return [g for g in s.lts("__g$").split(";") if g]


def build_one(s: OriginSession, rec: Recipe, dest: Path) -> dict[str, Any]:
    s.app.NewProject()
    dest.mkdir(parents=True, exist_ok=True)
    book = build_matrix(s) if rec.shape == "matrix" else build_sheet(s, rec.shape)
    row: dict[str, Any] = {
        "template": rec.template,
        "recipe_source": rec.note,
        "book": book,
        "attempts": [],
    }
    page = ""
    for cmds in rec.attempts:
        before = set(graph_pages(s))
        results = [s.lt(c.format(book=book)) for c in cmds]
        new = [g for g in graph_pages(s) if g not in before]
        page = new[0] if new else ""
        made = bool(page) and graph_exists(s, page)
        row["attempts"].append(
            {"cmds": [c.format(book=book) for c in cmds], "execute_ok": results, "made_graph": made}
        )
        if made:
            break
        page = ""
    if not page:
        return {**row, "status": "refused", "reason": "no recipe made a graph (see attempts)"}
    row["page"] = page
    graph = read_graph(s, page)
    row["graph"] = graph
    row["plot_types"] = sorted(
        {
            p["plot_type"]
            for lay in graph["layers"]
            for p in lay["plots"]
            if p.get("plot_type") is not None
        }
    )
    s.lt(f"win -a {page};")
    fwd = str(dest.resolve()).replace("\\", "/")
    s.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
    row["saved"] = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
    row["png"] = (dest / "specimen.png").exists()
    row["status"] = "built" if row["saved"] else "unsaved"
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--type", action="append", choices=[r.name for r in RECIPES])
    ap.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT)
    args = ap.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)
    manifest_path = args.out / "manifest.json"
    manifest: dict[str, Any] = (
        json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    )
    session: OriginSession | None = None
    try:
        for rec in RECIPES:
            if args.type and rec.name not in args.type:
                continue
            if session is None:
                session = OriginSession(args.out / "origin.pid").start()
                if not session.load_oc(HERE / "qz_oracle.c", args.out / "_oc"):
                    raise RuntimeError("qz_oracle.c failed to compile")
            t0 = time.monotonic()
            try:
                with session.deadline(args.timeout):
                    row = build_one(session, rec, args.out / rec.name)
            except Exception as exc:  # noqa: BLE001 - record and continue
                timed_out = session.timed_out
                session.close()
                session = None
                row = {"status": "timeout" if timed_out else "error", "reason": repr(exc)[:300]}
            row["seconds"] = round(time.monotonic() - t0, 2)
            row["type"] = rec.name
            (args.out / rec.name).mkdir(parents=True, exist_ok=True)
            (args.out / rec.name / "oracle.json").write_text(
                json.dumps(row, indent=1, ensure_ascii=False, default=str), encoding="utf-8"
            )
            manifest[rec.name] = {
                k: row.get(k) for k in ("status", "reason", "seconds", "plot_types", "template")
            }
            manifest_path.write_text(
                json.dumps(manifest, indent=1, sort_keys=True), encoding="utf-8"
            )
            print(
                f"{rec.name}: {row['status']} {row.get('plot_types', '')} {row.get('reason', '')}",
                flush=True,
            )
    finally:
        if session is not None:
            session.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
