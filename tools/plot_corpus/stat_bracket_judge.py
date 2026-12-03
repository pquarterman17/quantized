"""Judge the brackets and box positions the Statistics view draws against Origin (F-427, F-428).

Every ``Bracket`` of the 32 box pages of ``Significance_boxplot.opju`` (in the corpus twice) is
read from the file (``opju_stat_brackets.read_brackets``) and judged two ways:

* its centre ``(x1 + x2) / 2`` against Origin's own x of the object (page_size.json, COM): must be
  within 0.02 of a slot;
* each END against the centre of the box the stage draws there: the boxes stand where
  ``opju_stat_brackets.group_positions`` puts them (the rule the stage's
  ``lib/statGroupPositions.groupPositions`` computes, pinned by the wire fixture
  ``tests/fixtures/wire/stat_box_positions.json``), so an end is judged against the nearest drawn
  centre: within 0.06 of a slot, or listed. Ends are hand-placed in Origin, so a few lie further.

Local only (the corpus and the oracle are not in CI). Prints counts, then every end beyond 0.06;
exits 1 if a centre is wrong or an end is beyond 0.12.

    uv run python tools/plot_corpus/stat_bracket_judge.py [<page_size.json>] [<corpus public>]
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from score_import import import_specimen  # noqa: E402

from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402
from quantized.io.origin_project.opju_stat_brackets import (  # noqa: E402
    group_positions,
    read_brackets,
)

KEYS = (
    "he-xiaolin_Online-perceived-risk-study/Fig2/Significance_boxplot.opju",
    "clintonochwal-lab_comprehensive-master-s-degree-assignment-on-modeling-perceived-risk-in-"
    "autonomous-vehicles/Fig2/Significance_boxplot.opju",
)


STAR = re.compile(r"^(\*{1,4}|n\.?s\.?)$")
STAR_REACH = 0.1  # a star belongs to the bracket whose centre it stands within this of (slots)


def lone_brackets(fig: dict) -> tuple[int, int, int]:
    """``(brackets, stars, lone)`` of a page (identical objects once): each bracket (visible ones,
    as imported) takes the nearest unused star note whose x is within ``STAR_REACH`` of its
    centre; a bracket that takes none is alone (Origin's own page may leave one without a note)."""
    # Origin stacks identical objects on one another (an object copied in place): one drawn
    # bracket / star, so identical ones count once
    each = {
        (round(b["x1"], 3), round(b["x2"], 3), round(b["bar"], 3), round(b["y1"], 3)): b
        for b in fig.get("stat_brackets") or []
    }
    brackets = sorted(each.values(), key=lambda b: b["x1"] + b["x2"])
    stars = sorted(
        {
            (round(m["x"], 3), round(m["y"], 3)): m["x"]
            for m in fig.get("annotation_marks") or []
            if m.get("anchor") and STAR.match(m["text"])
        }.values()
    )
    free = sorted(stars)
    lone = 0
    for b in brackets:
        c = (b["x1"] + b["x2"]) / 2
        near = [x for x in free if abs(x - c) <= STAR_REACH]
        if near:
            free.remove(min(near, key=lambda x: abs(x - c)))
        else:
            lone += 1
    return len(brackets), len(stars), lone


def judge(oracle: dict, public: Path) -> tuple[Counter[str], list[str]]:
    tally: Counter[str] = Counter()
    off: list[str] = []
    table: list[str] = []
    for key in KEYS:
        path = public / key
        entry = oracle.get("public/" + key)
        if entry is None or not path.is_file():
            continue
        b = path.read_bytes()
        datasets, figs, _ = import_specimen(path)
        pages = {
            p["name"]: {o["name"]: o for o in p["layers"][0]["objects"]} for p in entry["pages"]
        }
        for fig in figs:
            if not fig.get("stat_boxes_at_k"):
                continue
            span = page_span(b, fig["name"])
            name = fig["curves"][0]["book"]
            book = next(d.metadata for d in datasets if d.metadata.get("origin_book") == name)
            texts = [str(book["column_comments"].get(c["y"], "")) for c in fig["curves"]]
            centres = group_positions(texts)
            tally["pages"] += 1
            nb, ns, lone = lone_brackets(fig)
            tally["brackets without a star"] += lone
            table.append(f"{fig['name']:10s} brackets {nb:3d}  stars {ns:3d}  lone {lone:3d}")
            for x in read_brackets(b, *span) if span else []:
                if x["hidden"]:
                    tally["hidden (not drawn)"] += 1
                    continue
                tally["brackets"] += 1
                o = pages[fig["name"]].get(x["name"])
                if o is not None and abs((x["x1"] + x["x2"]) / 2 - o["x"]) <= 0.02:
                    tally["centre equals Origin's x"] += 1
                for end in (x["x1"], x["x2"]):
                    gap = min(abs(end - c) for c in centres)
                    tally["ends"] += 1
                    tally["ends within 0.06"] += gap <= 0.06
                    tally["ends within 0.12"] += gap <= 0.12
                    if gap > 0.06:
                        page = fig["name"]
                        off.append(f"{page} {x['name']} end {end:.3f} is {gap:.3f} from a box")
    off += ["table " + t for t in table]
    return tally, off


def main(argv: list[str]) -> int:
    default = Path.home() / "origin_specimens_w35" / "page_size_oracle" / "page_size.json"
    oracle_path = Path(argv[1]) if len(argv) > 1 else default
    corpus = Path(__file__).resolve().parents[6] / "test-data" / "origin" / "public"
    public = Path(argv[2]) if len(argv) > 2 else corpus
    if not oracle_path.is_file() or not public.is_dir():
        print("no oracle or corpus here")
        return 2
    tally, off = judge(json.loads(oracle_path.read_text(encoding="utf-8")), public)
    for k, v in tally.items():
        print(f"{v:5d}  {k}")
    for line in off:
        print("  ", line)
    wrong_centres = tally["brackets"] - tally["centre equals Origin's x"]
    bad = wrong_centres or tally["ends"] - tally["ends within 0.12"]
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
