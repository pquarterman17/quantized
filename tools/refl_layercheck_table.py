"""Error rates of the "do I need this layer?" verdict from the records of
``tools/refl_layercheck_study.py``.

For each scenario and truth thickness (0 = no layer in the data): the share of data sets given each
verdict at the cuts in ``calc.refl_layercheck_verdict.CUTS``, for the quick statistic (BIC / 2) and,
where it was run, the thorough one (ln Bayes factor); then the pooled rates of a WRONG
"supported" (the data had no layer) and a WRONG "better without" (the data had a layer of at
least ``--min-t`` Angstrom) over a grid of cuts, which is how the cuts were chosen.

    uv run python tools/refl_layercheck_table.py sim_a.jsonl sim_b.jsonl
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

GRID = (1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 15.0)


def _load(paths: list[str]) -> list[dict[str, Any]]:
    rows = []
    for p in paths:
        for line in Path(p).read_text(encoding="utf8").splitlines():
            r = json.loads(line)
            if "error" not in r:
                rows.append(r)
    return rows


def _stat(r: dict[str, Any], which: str) -> float | None:
    if which == "thorough":
        return r.get("lnbf")
    return r.get("bic_nats") if r.get("judge", True) else None


def _rate(vals: list[float], pred: Any) -> str:
    n = len(vals)
    k = sum(1 for v in vals if pred(v))
    return f"{k:3d}/{n:<3d} {100 * k / n:5.1f}%" if n else "   -/-"


def per_scenario(rows: list[dict[str, Any]], which: str, cut: float) -> None:
    print(f"\n== {which} statistic, cut {cut:g}: supported / without / cannot-tell, by truth ==")
    by: dict[tuple[str, float], list[float]] = defaultdict(list)
    for r in rows:
        s = _stat(r, which)
        if s is not None:
            by[(r["scenario"], r["t"])].append(s)
    for (sc, t), v in sorted(by.items()):
        a = np.array(v)
        print(f"{sc:13s} t={t:5.1f} n={len(a):3d}  support {np.mean(a >= cut):5.2f}  "
              f"without {np.mean(a <= -cut):5.2f}  tell {np.mean(np.abs(a) < cut):5.2f}  "
              f"median {np.median(a):9.1f}")


DK = {"dead": 1}  # free values the part adds, where the record has none (``dk``)
GRID_W = (0.5, 1.0, 1.5, 1.7, 2.0, 2.5, 3.0, 4.0)


def _dk(r: dict[str, Any]) -> int:
    return int(r.get("dk") or DK.get(r["scenario"], 3))


def pooled(rows: list[dict[str, Any]], which: str, min_t: float, scen: set[str] | None = None
           ) -> None:
    sel = [r for r in rows if scen is None or r["scenario"] in scen]
    absent = [(s, _dk(r)) for r in sel if r["t"] == 0 and (s := _stat(r, which)) is not None]
    present = [(s, _dk(r)) for r in sel if r["t"] >= min_t and (s := _stat(r, which)) is not None]
    print(f"\n-- pooled, {which}: {len(absent)} data sets without the layer, {len(present)} with "
          f">= {min_t:g} A --")
    print(" support cut   wrong 'supported'      right 'supported'")
    for c in GRID:
        print(f"{c:8.1f}      {_rate([a for a, _ in absent], lambda v, c=c: v >= c)}    "
              f"{_rate([a for a, _ in present], lambda v, c=c: v >= c)}")
    print(" without margin per value   wrong 'without'        right 'without'")
    for c in GRID_W:
        print(f"{c:8.1f}                  "
              f"{_rate([s / k for s, k in present], lambda v, c=c: v <= -c)}    "
              f"{_rate([s / k for s, k in absent], lambda v, c=c: v <= -c)}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--min-t", type=float, default=10.0)
    ap.add_argument("--cut", type=float, default=3.0)
    a = ap.parse_args()
    rows = _load(a.files)
    print(f"{len(rows)} records")
    for which in ("quick", "thorough"):
        per_scenario(rows, which, a.cut)
        for name, scen in (("all", None), ("faithful", {"oxide", "weak", "dead", "superlattice"}),
                           ("errors/graded", {"errors_small", "errors_large", "graded"})):
            print(f"\n[{name}]", end="")
            pooled(rows, which, a.min_t, scen)
    times: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        times[r["kind"]].append(r["seconds"])
    for k, v in times.items():
        print(f"\n{k} check: median {np.median(v):.1f} s, 90th percentile "
              f"{np.percentile(v, 90):.1f} s ({len(v)})")


if __name__ == "__main__":
    main()
