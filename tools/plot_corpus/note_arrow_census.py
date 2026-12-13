"""Census of the notes and arrows the real import draws, over every corpus ``.opju`` (wave 53).

Per project the real import (``score_import.import_specimen``) runs and every figure's
``annotation_marks`` (note ``anchor``, ``rot``, ``frame``, ``fill``) and ``drawn_shapes`` (kind,
``head``) and ``drawn_shapes_refused`` (reason counts) are tallied. Run it before and after a
change; the two JSON files diff to the pages the change reaches::

    uv run python tools/plot_corpus/note_arrow_census.py \
        --out C:/Users/patri/origin_specimens_w53/census_before.json
"""

from __future__ import annotations

import argparse
import collections
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from score_import import import_specimen  # noqa: E402


def corpus_root() -> Path:
    here = Path(__file__).resolve()
    for p in here.parents:
        if (p / "test-data" / "origin").is_dir():
            return p / "test-data" / "origin"
    raise SystemExit("no ../test-data/origin beside this checkout")


def tally(figs: list[dict[str, Any]]) -> dict[str, Any]:
    c: collections.Counter[str] = collections.Counter()
    pages: dict[str, list[str]] = collections.defaultdict(list)
    for f in figs:
        name = str(f.get("name") or "?")
        for m in f.get("annotation_marks") or []:
            c["marks"] += 1
            c[f"anchor:{m.get('anchor', 'tl')}"] += 1
            if m.get("rot"):
                c["rot"] += 1
                pages[name].append(f"rot{m['rot']}")
            if m.get("frame"):
                c["frame"] += 1
                pages[name].append("frame")
            if m.get("anchor") in ("bl", "tr", "br"):
                pages[name].append(f"anchor:{m['anchor']}")
        for s in f.get("drawn_shapes") or []:
            c[f"shape:{s['kind']}"] += 1
            if s.get("head") == "both":
                c["shape:both"] += 1
                pages[name].append("both")
            if s.get("kind") == "curve":
                c["shape:curve"] += 1
                pages[name].append("curve")
        for why, n in (f.get("drawn_shapes_refused") or {}).items():
            c[f"refused:{why}"] += n
    return {"count": dict(c), "pages": {k: sorted(set(v)) for k, v in pages.items()}}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    root = corpus_root()
    files = sorted(root.rglob("*.opju"))
    if args.limit:
        files = files[: args.limit]
    out: dict[str, Any] = {}
    total: collections.Counter[str] = collections.Counter()
    for i, f in enumerate(files):
        rel = f.relative_to(root).as_posix()
        try:
            _books, figs, _fid = import_specimen(f)
        except Exception as e:  # noqa: BLE001 - a census records, never stops
            out[rel] = {"error": f"{type(e).__name__}: {e}"[:200]}
            continue
        row = tally(figs)
        out[rel] = row
        total.update(row["count"])
        if i % 25 == 0:
            print(i, len(files), flush=True)
    out["_total"] = dict(total)
    args.out.write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(json.dumps(dict(total), indent=1))


if __name__ == "__main__":
    main()
