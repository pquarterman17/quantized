"""Compare the importer's axis direction with Origin's read-back (``axis_reverse_oracle``).

Origin draws an axis right to left when ``layer.x.reverse`` is set XOR ``from > to`` is
stored. Our decode expresses a drawn-reversed axis as ``x_from > x_to`` (R-38). This walks
every ``.opju`` of ``axis_reverse_oracle/axis_reverse.json``, runs the figure extractor, and
for every layer both sides know counts, per axis:

    right      both reversed
    missed     Origin reversed, we draw it left to right  (a wrong figure we still ship)
    wrong      we reverse, Origin does not                (a NEW wrong value: blocks)
    plain      neither reversed

plus the layers Origin lists that the importer did not decode (``undecoded``). The oracle is
local and never committed; the corpus resolves like ``tests/origin_corpus.py``.

    uv run python tools/plot_corpus/axis_reverse_compare.py [--oracle DIR] [--corpus DIR]
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "src"))

from quantized.io.origin_project import figures_opju  # noqa: E402

DEFAULT_ORACLE = Path(
    os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35"
)


def origin_reversed(layer: dict[str, Any], axis: str) -> bool:
    """Drawn right to left (top to bottom): the switch XOR a stored ``from > to``."""
    return bool(layer[f"{axis}_reverse"]) != (layer[f"{axis}_from"] > layer[f"{axis}_to"])


def compare_project(
    raw: bytes, entry: dict[str, Any]
) -> tuple[Counter[str], list[tuple[str, int, str, str]]]:
    """``(counts, rows)``; a row is ``(page, layer, axis, verdict)`` for every non-plain layer."""
    pages = {p.get("name"): p for p in entry["pages"] if "layers" in p}
    counts: Counter[str] = Counter()
    rows: list[tuple[str, int, str, str]] = []
    seen: set[tuple[str, int]] = set()
    for fig in figures_opju.extract_figures_opju(raw):
        layers = pages.get(fig["name"], {}).get("layers", [])
        if not 1 <= fig["layer"] <= len(layers):
            continue
        layer = layers[fig["layer"] - 1]
        seen.add((fig["name"], fig["layer"]))
        for axis in ("x", "y"):
            ours = fig[f"{axis}_from"] > fig[f"{axis}_to"]
            theirs = origin_reversed(layer, axis)
            verdict = (
                "plain"
                if not (ours or theirs)
                else ("right" if ours and theirs else "wrong" if ours else "missed")
            )
            counts[f"{axis}_{verdict}"] += 1
            if verdict != "plain":
                rows.append((fig["name"], fig["layer"], axis, verdict))
    for name, page in pages.items():
        for layer in page["layers"]:
            if (name, layer["index"] + 1) in seen:
                continue
            counts["undecoded"] += 1
            for axis in ("x", "y"):
                if origin_reversed(layer, axis):
                    counts[f"{axis}_undecoded_reversed"] += 1
                    rows.append((name, layer["index"] + 1, axis, "undecoded"))
    return counts, rows


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, default=DEFAULT_ORACLE)
    ap.add_argument("--corpus", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    if args.corpus is None:
        from axis_title_oracle import find_corpus

        args.corpus = find_corpus()
    data = json.loads(
        (args.oracle / "axis_reverse_oracle" / "axis_reverse.json").read_text(encoding="utf-8")
    )
    total: Counter[str] = Counter()
    for rel, entry in data.items():
        if rel == "_meta" or entry.get("status") != "ok":
            continue
        counts, rows = compare_project((args.corpus / rel).read_bytes(), entry)
        total.update(counts)
        for page, layer, axis, verdict in rows:
            print(f"{verdict:10s} {axis} {rel} {page} layer {layer}")
    print(json.dumps(dict(sorted(total.items()))))
    return 1 if total["x_wrong"] or total["y_wrong"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
