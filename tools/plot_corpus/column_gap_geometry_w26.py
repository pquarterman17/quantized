"""Measure where Origin DRAWS a column chart's bars for a given Gap (wave 26, ``origin-decodes``).

One column chart per (series count, Gap): X = 1..8 with the X range fixed to 0.5..8.5 (a slot is
an eighth of the frame), no legend, exported by Origin as a PNG; the bars of every category are
measured on a row just above the X axis: the run of non-white pixels is a cluster, and the cluster
width and each bar's width are reported as a fraction of one slot. Output
``<out>/geometry/<name>.png`` and ``geometry.json``.

    uv run --no-project --with pywin32 --with numpy --with pillow python \
        tools/plot_corpus/column_gap_geometry_w26.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from column_gap_w26 import DEFAULT_OUT, make_columns, spacing  # noqa: E402
from names_w52 import export, start  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

WIDTH_PX = 1600


def measure(png: Path) -> dict[str, Any]:
    import numpy as np
    from PIL import Image

    a = np.asarray(Image.open(png).convert("L")).astype(int)
    dark = a < 100
    rows = np.where(dark.sum(axis=1) > 0.4 * a.shape[1])[0]
    cols = np.where(dark.sum(axis=0) > 0.4 * a.shape[0])[0]
    x0, x1, ybot = int(cols.min()), int(cols.max()), int(rows.max())
    slot = (x1 - x0) / 8.0
    row = a[ybot - 3, x0 + 3 : x1 - 2] < 245
    runs: list[tuple[int, int]] = []
    start_i = None
    for i, v in enumerate(row):
        if v and start_i is None:
            start_i = i
        if not v and start_i is not None:
            runs.append((start_i + x0 + 3, i - 1 + x0 + 3))
            start_i = None
    if start_i is not None:
        runs.append((start_i + x0 + 3, len(row) - 1 + x0 + 3))
    clusters: dict[int, list[tuple[int, int]]] = {}
    for lo, hi in runs:
        k = int(((lo + hi) / 2 - x0) // slot)
        clusters.setdefault(k, []).append((lo, hi))
    out = []
    for k, rs in sorted(clusters.items()):
        out.append(
            {
                "category": k + 1,
                "cluster": round((rs[-1][1] - rs[0][0] + 1) / slot, 4),
                "runs": [round((hi - lo + 1) / slot, 4) for lo, hi in rs],
            }
        )
    return {"slot_px": round(slot, 2), "categories": out}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT.parent)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    dest = args.out / "geometry"
    dest.mkdir(parents=True, exist_ok=True)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        for n in (1, 3):
            for gap in (0, 20, 50, 100):
                name = f"n{n}_gap{gap}"
                with s.deadline(120):
                    page = make_columns(s, n)
                    s.lt(f"set %C -vg {gap};")
                    s.lt("layer.x.from = 0.5; layer.x.to = 8.5; layer.y.from = 0; layer.y.to = 10;")
                    s.lt("legend -d; layer.x.showGrids = 0; layer.y.showGrids = 0;")
                    got = spacing(s, page, dest)
                    ok = export(s, page, dest, name, WIDTH_PX)
                rows[name] = {"n": n, "gap": gap, "readback": got, "png": ok}
                if ok:
                    rows[name].update(measure(dest / f"{name}.png"))
                print(
                    name,
                    got.get("Gap"),
                    [c["cluster"] for c in rows[name].get("categories", [])][:3],
                    [c["runs"] for c in rows[name].get("categories", [])][:1],
                    flush=True,
                )
    finally:
        s.close()
    (dest / "geometry.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
