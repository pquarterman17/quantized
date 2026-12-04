"""Which statistics pages of the corpus carry typed text or drawn shapes (F-665).

For every graph page of every ``.opju`` under the corpus (through the real import,
``score_import.import_specimen``) whose curves are all one statistics plot (bar, box, violin,
strip, histogram), list its notes (``annotation_marks``: text, place in data units of Origin's
axes, anchor) and drawn shapes (``drawn_shapes``), with the layer's axis range. Categories stand
at 1, 2, 3 ... on a box / violin / strip / bar page, its x axis running ``0.5`` to ``N + 0.5``.

    uv run python tools/plot_corpus/stat_text_census.py [<corpus root>] [--json out.json]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from import_compare import drawn_kind  # noqa: E402
from score_import import import_specimen  # noqa: E402

KINDS = {"bar", "column", "box", "violin", "strip", "histogram"}
SKIP = {"generated", "_exports"}


def page_row(path: Path, fig: dict[str, Any], kind: str) -> dict[str, Any]:
    marks = fig.get("annotation_marks") or []
    shapes = fig.get("drawn_shapes") or []
    return {
        "file": path.name,
        "page": fig.get("name"),
        "kind": kind,
        "x": [fig.get("x_from"), fig.get("x_to")],
        "y": [fig.get("y_from"), fig.get("y_to")],
        "log": [bool(fig.get("x_log")), bool(fig.get("y_log"))],
        "notes": [
            {"text": m.get("text"), "x": m.get("x"), "y": m.get("y"), "anchor": m.get("anchor")}
            for m in marks
        ],
        "shapes": [
            {k: s.get(k) for k in ("kind", "x1", "y1", "x2", "y2") if k in s} for s in shapes
        ],
        "axis_title_blank": [fig.get("x_title") == "", fig.get("y_title") == ""],
    }


def census(root: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for path in sorted(root.rglob("*.opju")):
        if SKIP & set(path.relative_to(root).parts):
            continue
        try:
            _datasets, figs, _ = import_specimen(path)
        except Exception:  # an unreadable file is not a page
            continue
        for fig in figs:
            kind = drawn_kind(fig.get("curves") or [])
            if kind in KINDS and (fig.get("annotation_marks") or fig.get("drawn_shapes")):
                rows.append(page_row(path, fig, kind))
    return rows


def main(argv: list[str]) -> int:
    args = [a for a in argv[1:] if not a.startswith("--")]
    out = argv[argv.index("--json") + 1] if "--json" in argv else None
    if out and out in args:
        args.remove(out)
    default = Path(__file__).resolve().parents[6] / "test-data" / "origin"
    root = Path(args[0]) if args else default
    rows = census(root / "public" if (root / "public").is_dir() else root)
    for r in rows:
        texts = ", ".join(repr(n["text"]) for n in r["notes"][:6])
        print(f"{r['file']}:{r['page']} [{r['kind']}] x{r['x']} y{r['y']} "
              f"notes={len(r['notes'])} shapes={len(r['shapes'])} {texts}")
    print(f"{len(rows)} statistics pages with text or shapes")
    if out:
        Path(out).write_text(json.dumps(rows, indent=1, default=str), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
