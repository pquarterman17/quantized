"""Origin COM oracle for ONE project: per layer tick-mark state and per plot drop lines.

Loads the project (never saved) into a fresh hidden ``Origin.Application`` (never
``ApplicationSI``: see ``export_axis_ranges.py``) and records, for every graph page and layer,

* ``x`` / ``y``: ``layer.<axis>.ticks`` (the tick direction), ``.showAxes`` (the sides drawn),
  ``.showLabels``, ``.minorTicks``, ``.majorTicks`` and ``.inc`` (F-1067);
* ``plots``: per data plot ``get %C -lv`` (vertical drop lines on), ``-lvw`` (their width), ``-l``
  (connect), ``-z`` (symbol size), ``-k`` (symbol shape) and the dataset reference (F-1040, F-1068);
  ``-lh`` / ``-lhw`` / ``-lhc`` (horizontal drop lines) and ``-lvc`` (vertical colour, -8 = the
  plot's own) added for F-1120.

Drive many files with ``run_axis_oracle.py``
(``<list.json> <outdir> [timeout_s] export_drops_ticks.py``):
a page-limit modal hangs COM silently and that runner kills only the exact recorded PID.

LabTalk trap: a double named ``__g`` beside a string ``__g$`` read back 0 from ``get %C``
(a silent name clash: every plot looked drop-line free), so the names here are distinct.

Usage (Windows, Origin installed, pywin32 available)::

    uv run --with pywin32 python -I tools/origin_compare/export_drops_ticks.py <project> <out.json>
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # ``-I`` omits the script dir

from origin_proc import origin_pids, pid_file  # noqa: E402

_SENTINEL = -987654321.0
_AXIS_PROPS = (
    "ticks",
    "showAxes",
    "showLabels",
    "minorTicks",
    "majorTicks",
    "inc",
)
_GET_OPTS = {
    "lv": "drop_v",
    "lvw": "drop_w",
    "lvc": "drop_vc",
    "lh": "drop_h",
    "lhw": "drop_hw",
    "lhc": "drop_hc",
    "l": "connect",
    "z": "size",
    "k": "shape",
}
_MAX_PLOTS = 80


def export(src: Path, out: Path) -> None:
    import win32com.client as wc  # Windows-only optional dependency

    before = origin_pids()
    app = wc.DispatchEx("Origin.Application")
    new = sorted(origin_pids() - before)
    pid_file(out).write_text(json.dumps(new if len(new) == 1 else []), encoding="utf-8")
    try:
        app.Visible = 0

        def lt(cmd: str) -> bool:
            return bool(app.Execute(cmd))

        def ltn(expr: str) -> float | None:
            lt(f"double __d = {_SENTINEL};")
            lt(f"__d = {expr};")
            v = float(app.LTVar("__d"))
            return None if v == _SENTINEL else v

        # The corpus is read-only: Origin loads a scratch copy that is never saved.
        scratch = out.parent / "_copy" / f"{out.stem}{src.suffix.lower()}"
        scratch.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, scratch)
        if not app.Load(str(scratch.resolve())):
            out.write_text(json.dumps({"load": False}), encoding="utf-8")
            return
        lt('string __pages$ = "";')
        lt('doc -e P { __pages$ = "%(__pages$)%H|"; }')
        pages: dict[str, list[dict[str, object]]] = {}
        for g in (p for p in str(app.LTStr("__pages$")).split("|") if p):
            if g.startswith("sparkline"):
                continue
            lt(f"win -a {g};")
            layers: list[dict[str, object]] = []
            for li in range(1, int(ltn("page.nlayers") or 0) + 1):
                lt(f"page.active = {li}; layer -c;")  # ``get %C`` reads the CHOSEN layer
                row: dict[str, object] = {"layer": li}
                for ax in ("x", "y"):
                    row[ax] = {p: ltn(f"layer.{ax}.{p}") for p in _AXIS_PROPS}
                plots: list[dict[str, object]] = []
                for pi in range(1, _MAX_PLOTS + 1):
                    if ltn(f"layer.plot{pi}.color") is None:
                        break  # plot pi does not exist on this layer
                    lt(f"layer.plot = {pi};")
                    lt(f"range -w __rp = {pi};")
                    lt('string __s$ = ""; __s$ = "%(__rp)";')
                    rec: dict[str, object] = {"plot": pi, "ref": str(app.LTStr("__s$"))}
                    for opt, name in _GET_OPTS.items():
                        lt(f"double __gv = {_SENTINEL};")
                        lt(f"get %C -{opt} __gv;")
                        v = float(app.LTVar("__gv"))
                        rec[name] = None if v == _SENTINEL else v
                    plots.append(rec)
                row["plots"] = plots
                layers.append(row)
            pages[g] = layers
        out.write_text(json.dumps({"load": True, "pages": pages}, indent=1), encoding="utf-8")
    finally:
        try:
            app.Exit()
        except Exception:  # noqa: BLE001 -- the instance may already be gone
            pass


if __name__ == "__main__":
    export(Path(sys.argv[1]), Path(sys.argv[2]))
