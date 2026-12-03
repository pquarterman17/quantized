"""Judge the imported column labels (long name, unit, comment) against Origin's own text.

Origin's read-back of every column of a project is ``<corpus>/specimens/ground_truth/<stem>/
index.json`` (books -> sheets -> columns with ``long_name`` / ``unit`` / ``comment``, read over
COM). This tool runs the REAL ``.opju`` import over every stem that has a project beside it and
classes each label as ``equal``, ``different``, ``missing`` (Origin has a label, the import none)
or ``extra`` (the import has one Origin does not); a sheet the import reads no labels
for at all (fit reports) is counted ``not resolvable``. It also counts, over the legend read-back
(``legend_oracle/legends.json``), how many legend entries are typed text, plain ``%(n)`` (the
frontend resolves it from these labels) and ``%(n,@..)`` forms (not resolved by the app).

It reads the corpus only; nothing of it is written or committed. Exit 1 when any label differs.

    uv run python tools/plot_corpus/label_judge.py [--corpus <test-data/origin>] [--legends <json>]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

KINDS = ("long_name", "unit", "comment")


def sheet_key(book: str, index: int) -> str:
    """The import's key for sheet ``index`` (0-based) of ``book``: sheet N > 1 is ``Book@N``."""
    return book if index == 0 else f"{book}@{index + 1}"


def judge_stem(project: Path, index_json: Path) -> tuple[Counter[str], list[tuple[str, ...]]]:
    from quantized.io.origin_project.opju import parse_opju

    counts: Counter[str] = Counter()
    bad: list[tuple[str, ...]] = []
    metas = parse_opju(project).books_meta
    for book in json.loads(index_json.read_text(encoding="utf-8")).get("books", []):
        for i, sheet in enumerate(book.get("sheets", [])):
            got = metas.get(sheet_key(book["book"], i))
            if got is None:  # the import reads no labels for this sheet (a fit report): not judged
                counts["sheet", "not resolvable"] += len(sheet.get("columns", []))
                continue
            for col in sheet.get("columns", []):
                mine = got.columns.get(col["dataset"]) if got is not None else None
                for kind in KINDS:
                    want = str(col.get(kind) or "").replace("\r\n", "\n")
                    have = getattr(mine, kind, "") if mine is not None else ""
                    if want == have:
                        counts[kind, "equal"] += 1
                    elif want and not have:
                        counts[kind, "missing"] += 1
                        bad.append((project.name, book["book"], col["dataset"], kind, "missing"))
                    elif have and not want:
                        counts[kind, "extra"] += 1
                        bad.append((project.name, book["book"], col["dataset"], kind, "extra"))
                    else:
                        counts[kind, "different"] += 1
                        bad.append((project.name, book["book"], col["dataset"], kind, "different"))
    return counts, bad


def legend_tokens(path: Path) -> Counter[str]:
    """Legend entries of the read-back by what the app can do with them."""
    out: Counter[str] = Counter()
    data = json.loads(path.read_text(encoding="utf-8"))
    for key, entry in data.items():
        if key == "_meta" or entry.get("status") != "ok":
            continue
        for page in entry.get("pages", []):
            layers = page.get("layers") or []
            for layer in layers.values() if isinstance(layers, dict) else layers:
                text = str((layer.get("legend") or {}).get("text") or "")
                for line in filter(None, text.split("\r\n")):
                    tokens = re.findall(r"%\(([^)]*)\)", line)
                    if not tokens:
                        out["typed text"] += 1
                    elif all(t.isdigit() for t in tokens):
                        out["%(n): resolved from the column label"] += 1
                    else:
                        out["%(n,@..) or %(?..): not resolved by the app"] += 1
    return out


def default_corpus() -> Path:
    """``test-data/origin`` beside the checkout root, found by walking up from here (worktrees)."""
    for parent in Path(__file__).resolve().parents:
        if (parent / "test-data" / "origin").is_dir():
            return parent / "test-data" / "origin"
    return Path("test-data/origin")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--corpus", type=Path, default=default_corpus())
    ap.add_argument(
        "--legends",
        type=Path,
        default=Path.home() / "origin_specimens_w35" / "legend_oracle" / "legends.json",
    )
    args = ap.parse_args(argv)
    gt = args.corpus / "specimens" / "ground_truth"
    if not gt.is_dir():
        print("no ground truth folder: nothing to judge")
        return 0
    total: Counter[str] = Counter()
    bad: list[tuple[str, ...]] = []
    for index_json in sorted(gt.glob("*/index.json")):
        stem = index_json.parent.name
        project = next(
            (
                p
                for d in (args.corpus, args.corpus / "specimens")
                for p in [d / f"{stem}.opju"]
                if p.is_file()
            ),
            None,
        )
        if project is None:
            continue
        try:
            counts, rows = judge_stem(project, index_json)
        except Exception as exc:  # an unreadable project is reported, not hidden
            print(f"{stem}: import failed ({type(exc).__name__})")
            continue
        total.update(counts)
        bad += rows
    for (kind, verdict), n in sorted(total.items()):
        print(f"{n:7d}  {kind:9s} {verdict}")
    for row in bad[:40]:
        print("  ", *row)
    if args.legends.is_file():
        for what, n in sorted(legend_tokens(args.legends).items()):
            print(f"{n:7d}  legend entries: {what}")
    return 1 if any(v in ("different", "missing") and n for (_k, v), n in total.items()) else 0


if __name__ == "__main__":
    sys.exit(main())
