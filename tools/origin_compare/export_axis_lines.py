"""Origin COM oracle for ONE project: per layer, each axis' shown sides and decimals.

Loads the project (never saved) into a fresh hidden ``Origin.Application`` (never
``ApplicationSI``: see ``export_axis_ranges.py``) and records, for every graph page and layer, per
axis ``x`` / ``y``: ``.showAxes`` (bit field: 1 bottom / left, 2 top / right), ``.showLabels``,
``.label.decPlaces`` (-1 automatic), ``.label.numFormat``, ``.label.type`` and ``.type``.

Drive many files with ``run_axis_oracle.py``
(``<list.json> <outdir> [timeout_s] export_axis_lines.py``).

Usage (Windows, Origin installed, pywin32 available)::

    uv run --with pywin32 python -I tools/origin_compare/export_axis_lines.py <project> <out.json>
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # ``-I`` omits the script dir

from origin_proc import origin_pids, pid_file  # noqa: E402

_SENTINEL = -987654321.0
_AXIS_PROPS = {
    "showAxes": "showAxes",
    "showLabels": "showLabels",
    "decPlaces": "label.decPlaces",
    "numFormat": "label.numFormat",
    "labelType": "label.type",
    "type": "type",
}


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
                    row[ax] = {k: ltn(f"layer.{ax}.{p}") for k, p in _AXIS_PROPS.items()}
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
