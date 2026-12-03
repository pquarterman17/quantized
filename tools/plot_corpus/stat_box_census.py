"""Count the boxes the Statistics view draws against the curves the importer decoded, for every
box / violin / strip page of the corpus (F-425).

For each such page of every ``.opju`` under the corpus (through the REAL
import, ``score_import.import_specimen``): the curves decoded, the boxes the stage draws (a curve
whose Y is a column of its dataset, or the sheet's X column when ``originStatMarks.xBoxAt`` holds:
every other curve a column of the dataset, no repeated column, X at the default), and Origin's
box count where the layer's x range is ``0.5`` to ``N + 0.5`` (F-383). A page whose drawn count is
below its curve count loses a box silently: it is listed.

    uv run python tools/plot_corpus/stat_box_census.py [<corpus root>]
"""

from __future__ import annotations

import collections
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from score_import import import_specimen  # noqa: E402

KINDS = {"box", "violin", "strip"}


def census(root: Path) -> tuple[collections.Counter[str], list[str]]:
    total: collections.Counter[str] = collections.Counter()
    lost: list[str] = []
    skip = {"generated", "_exports"}
    for path in sorted(root.rglob("*.opju")):
        if skip & set(path.relative_to(root).parts):
            continue
        try:
            datasets, figs, _ = import_specimen(path)
        except Exception:  # an unreadable file is not a box page
            total["unreadable files"] += 1
            continue
        books = {str(d.metadata.get("origin_book")): d.metadata for d in datasets}
        for fig in figs:
            curves = fig.get("curves") or []
            if not curves or {c.get("plotType") for c in curves} - KINDS:
                continue
            total["stat pages"] += 1
            meta = books.get(str(curves[0].get("book")), {})
            letters = [str(n) for n in meta.get("origin_column_names") or []]
            xname = str(meta.get("x_column_name") or "")
            ys = [str(c.get("y")) for c in curves]
            plain = sum(1 for y in ys if y in letters)
            one_x = bool(xname) and xname in ys and plain == len(ys) - 1
            with_x = one_x and len(set(ys)) == len(ys)
            drawn = plain + (1 if with_x else 0)
            n_axis = fig.get("x_to", 0) - 0.5 if fig.get("x_from") == 0.5 else None
            total["curves decoded"] += len(ys)
            total["boxes drawn"] += drawn
            if drawn < len(ys):
                total["pages that lose a box"] += 1
                lost.append(f"{path.name}:{fig['name']} decoded {len(ys)} drawn {drawn}")
            if n_axis is not None and float(n_axis).is_integer():
                total["pages with an x range 0.5..N+0.5"] += 1
                if int(n_axis) != len(ys):
                    total["pages whose N differs from the decoded curves"] += 1
                    name = f"{path.name}:{fig['name']}"
                    lost.append(f"{name} axis N {int(n_axis)} decoded {len(ys)}")
    return total, lost


def main(argv: list[str]) -> int:
    default = Path(__file__).resolve().parents[6] / "test-data" / "origin"
    root = Path(argv[1]) if len(argv) > 1 else default
    total, lost = census(root / "public" if (root / "public").is_dir() else root)
    for k, v in sorted(total.items()):
        print(f"{v:6d}  {k}")
    for line in lost:
        print("  ", line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
