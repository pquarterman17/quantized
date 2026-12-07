"""List the tree nodes whose value separates histogram-layer carriers from non-carriers (no COM).

Reads the dumps ``hist_a8_trees.py`` wrote (``<root>/hist_a8/<group>__<page>_L<n>/{layer,plot0,
hist}.txt``). A node is a candidate when it takes ONE value on every carrier and NONE of those
values on any non-carrier or AutoBin-off control (``--strict``) or, by default, when carriers and
non-carriers share no value. Values are the ``string|number`` text; position-like or per-graph
nodes (sizes, ids) separate by chance and are filtered by requiring all carriers to agree.

    python tools/plot_corpus/hist_a8_diff.py C:/Users/patri/origin_specimens_w35/hist_a8
"""

from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

PARTS = ("layer", "plot0", "hist")


def load(folder: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for part in PARTS:
        f = folder / f"{part}.txt"
        if not f.exists():
            continue
        for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
            path, sep, val = line.partition("=")
            if sep:
                out[f"{part}:{path}"] = val
    return out


def candidates(groups: dict[str, list[dict[str, str]]]) -> list[tuple[str, str, set[str]]]:
    """Nodes with one value across all carriers, absent from every other group's values."""
    carriers = groups.get("carrier", [])
    others = [t for g, ts in groups.items() if g != "carrier" for t in ts]
    result = []
    for key in sorted(set().union(*carriers) if carriers else ()):
        cvals = {t.get(key, "<absent>") for t in carriers}
        if len(cvals) != 1:
            continue
        ovals = {t.get(key, "<absent>") for t in others}
        if cvals & ovals:
            continue
        result.append((key, next(iter(cvals)), ovals))
    return result


def main(argv: list[str] | None = None) -> int:
    root = Path((argv or sys.argv[1:])[0])
    groups: dict[str, list[dict[str, str]]] = defaultdict(list)
    for d in sorted(p for p in root.iterdir() if p.is_dir() and "__" in p.name):
        groups[d.name.split("__")[0]].append(load(d))
    print({g: len(v) for g, v in groups.items()})
    for key, cval, ovals in candidates(groups):
        print(f"{key}\n    carriers={cval}\n    others={sorted(ovals)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
