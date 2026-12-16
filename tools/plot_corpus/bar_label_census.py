"""Per-plot data labels of every graph page of a project, read back from Origin (F-1250 onward).

For each ``.opju`` given, loads a COPY in an owned ``Origin.Application`` and, for every graph page
and plot with data labels on (``get %C -q`` = 1), records the plot type and the label options
``-qm`` (form), ``-qp`` (position), ``-qs`` (size), ``-qc`` (colour), ``-qf`` (face) and the
tree's ``Label/FormatString``, ``XOffset``, ``YOffset``, ``Rotate`` next to
Origin's own PNG of the page. Writes ``census.json`` and ``<project>__<page>.png`` to ``--out``.

    uv run --no-project --with pywin32 python tools/plot_corpus/bar_label_census.py \\
        --corpus <a.opju> [<b.opju> ...] --out DIR

Nothing under ``test-data`` or the repo is written (``variant_specimens.refuse_out``).
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_build import fmt_get  # noqa: E402
from variant_specimens import TOOLS_C, refuse_out  # noqa: E402

OPTS = "mpscf"


def _get(s: OriginSession, opt: str) -> float | None:
    s.lt("double __g = -987654;")
    s.lt(f"get %C -{opt} __g;")
    v = float(s.app.LTVar("__g"))
    return None if v == -987654 else v


def census(corpora: list[Path], out: Path) -> list[dict[str, object]]:
    s = OriginSession(out / "origin.pid").start()
    for name in TOOLS_C:
        if not s.load_oc(HERE / name, out / "_oc"):
            s.close()
            raise RuntimeError(f"{name} failed to compile")
    rows: list[dict[str, object]] = []
    d = str(out).replace("\\", "/")
    try:
        for n, src in enumerate(corpora):
            dst = out / f"copy{n}.opju"
            shutil.copyfile(src, dst)
            with s.deadline(600):
                s.app.NewProject()
                s.app.Load(str(dst.resolve()))
                s.lt('string __l$ = ""; doc -e P { __l$ = __l$ + "%H|"; }')
                for g in [p for p in str(s.app.LTStr("__l$")).split("|") if p]:
                    hit = False
                    for lay in range(int(s.ltn(f'qz_nlayers("{g}")') or 0)):
                        s.lt(f"win -a {g}; page.active = {lay + 1}; layer -c;")
                        for i in range(1, int(s.ltn(f'qz_nplots("{g}", {lay})') or 0) + 1):
                            s.lt(f"layer.plot = {i};")
                            if _get(s, "q") != 1:
                                continue
                            hit = True
                            row: dict[str, object] = {k: _get(s, "q" + k) for k in OPTS}
                            for key in ("FormatString", "XOffset", "YOffset", "Rotate"):
                                path = f"Page/Layers/All/Columns/AllColumns/Label/{key}"
                                got = fmt_get(s, g, f"{lay}:{i - 1}", path)
                                row[key] = got["number"] if key != "FormatString" else got["raw"]
                            s.lt(
                                f"win -a {g}; page.active = {lay + 1}; layer -c; layer.plot = {i};"
                            )
                            rows.append(
                                {"project": src.name, "page": g, "layer": lay, "plot": i, **row}
                            )
                    if hit:
                        stem = re.sub(r"[^A-Za-z0-9]+", "_", src.stem)[:30]
                        s.lt(f"win -a {g}; page.active = 1;")
                        s.lt(
                            f'expGraph type:=png path:="{d}" filename:="{stem}__{g}" '
                            "overwrite:=replace tr1.unit:=2 tr1.width:=1400;"
                        )
            print(src.name, sum(1 for r in rows if r["project"] == src.name), flush=True)
    finally:
        s.close()
    return rows


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--corpus", type=Path, nargs="+", required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    rows = census(args.corpus, args.out)
    (args.out / "census.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
