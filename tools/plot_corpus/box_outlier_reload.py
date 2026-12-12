"""Reload each box-outlier specimen in an owned Origin and read the outlier leaves back.

Lane box-outliers (F-925). The saved bytes of ``AutoSymbol`` 0 and 1 are identical, so this asks
Origin itself what a FILE says: each specimen is COPIED, loaded (``app.Load``), the five
``Outliers/OutlierSub`` leaves are read back and the graph is exported to a PNG. Nothing is saved.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/box_outlier_reload.py \
        --specimens C:/Users/patri/origin_specimens_w35/box_outliers --family-only
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from variant_build import fmt_get  # noqa: E402
from variant_recipes_box_outliers import LEAVES, SUB  # noqa: E402
from variant_specimens import refuse_out, start  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--specimens", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args(argv)
    out = args.out or args.specimens / "_reload"
    refuse_out(out)
    out.mkdir(parents=True, exist_ok=True)
    session = start(args.specimens.parent)
    result: dict[str, dict[str, str]] = {}
    try:
        for spec in sorted(args.specimens.glob("*/specimen.opju")):
            name = spec.parent.name
            dst = out / f"{name}.opju"
            shutil.copy2(spec, dst)
            session.app.NewProject()
            if not session.app.Load(str(dst.resolve())):
                result[name] = {"error": "Load returned false"}
                continue
            page = json.loads((spec.parent / "oracle.json").read_text())["page"]
            session.lt(f"win -a {page}; page.active = 1; layer -c; layer.plot = 1;")
            row = {}
            for leaf in LEAVES:
                got = fmt_get(session, page, "0:0", f"{SUB}/{leaf}")
                row[leaf] = str(got.get("raw", got) if isinstance(got, dict) else got)
            fwd = str(out.resolve()).replace("\\", "/")
            session.lt(f"win -a {page};")
            session.lt(f'expGraph type:=png path:="{fwd}" filename:="{name}" overwrite:=replace;')
            result[name] = row
            print(name, row, flush=True)
    finally:
        session.close()
    (out / "reload.json").write_text(json.dumps(result, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
