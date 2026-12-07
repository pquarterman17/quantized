"""Judge the stars the Statistics view draws against Origin's own page-unit boxes (F-424).

Every star of the box-plot pages of ``Significance_boxplot.opju`` (the file is in the corpus
twice) goes through the REAL import (``score_import.import_specimen``) and the seed's rule
(``frontend/src/lib/originStatMarks.ts``: anchor ``tc`` / ``bc``, star text, box k at x = k). Its
DRAWN position is then computed the way the stage computes it, a fraction ``(x - 0.5) / n`` of the
plot width (``statDrawPageMarks.starFraction``, pinned by the wire fixture
``tests/fixtures/wire/stat_page_marks.json``) and the data y, placed on the page through the
layer's frame, and compared with the centre / top / bottom of Origin's text box in PAGE units read
back by COM (``page_size_oracle.py``: ``page_size.json``). Independent of the decoder: the decoder
reads the position from the file's text record, this reads Origin's own answer.

* x: the box's horizontal centre against the drawn centre (a ``tc`` / ``bc`` anchor is centred).
* y: ``tc`` the box's top edge, ``bc`` its bottom edge, against the drawn anchor.

Tolerance: 0.003 of the page in x and 0.004 in y (the page-text-layer's own, F-366). Local only:
the oracle and the corpus are not in CI. Prints one line and exits 1 on any wrong star.

    uv run python tools/plot_corpus/stat_star_judge.py [<oracle page_size.json>] [<corpus root>]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from score_import import import_specimen  # noqa: E402

TOL_X = 0.003
TOL_Y = 0.004
KEY = "he-xiaolin_Online-perceived-risk-study/Fig2/Significance_boxplot.opju"
TWIN = (
    "clintonochwal-lab_comprehensive-master-s-degree-assignment-on-modeling-perceived-risk-"
    "in-autonomous-vehicles/Fig2/Significance_boxplot.opju"
)
ANCHORS = {"tc": "top", "bc": "bottom"}


def _drawn(fig: dict, star: dict, layer: dict, page: dict) -> tuple[float, float]:
    """The star's drawn position as fractions of the page, the stage's way."""
    n = len(fig["curves"])
    fx = (star["x"] - 0.5) / n  # starFraction
    lo, hi = fig["y_from"], fig["y_to"]
    fy = (hi - star["y"]) / (hi - lo)  # a value to a fraction of the plot height, top down
    px = layer["left"] / 100 + fx * layer["width"] / 100
    py = layer["top"] / 100 + fy * layer["height"] / 100
    return px, py


def judge(oracle: dict, corpus: Path) -> dict[str, int]:
    out = {"stars": 0, "wrong": 0, "unmatched": 0}
    for key in (KEY, TWIN):
        path = corpus / key
        entry = next((v for k, v in oracle.items() if k.endswith(key)), None)
        if entry is None or not path.is_file():
            print(f"skip {key}: not available")
            continue
        _ds, figs, _rep = import_specimen(path)
        pages = {p["name"]: p for p in entry["pages"]}
        for fig in figs:
            if not fig.get("stat_boxes_at_k") or fig["name"] not in pages:
                continue
            page = pages[fig["name"]]
            layer = page["layers"][0]
            objs = [o for o in layer["objects"] if str(o["name"]).lower().startswith("text")]
            for star in fig.get("annotation_marks") or []:
                if star.get("anchor") not in ANCHORS or set(star["text"]) - {"*"}:
                    continue
                out["stars"] += 1
                hit = [
                    o for o in objs
                    if abs(o["x"] - star["x"]) < 1e-6 and o["anchor"] in (4.0, 6.0)
                ]
                if not hit:
                    out["unmatched"] += 1
                    print(f"UNMATCHED {fig['name']} {star}: no oracle text at that x")
                    continue
                px, py = _drawn(fig, star, layer, page)
                # two notes can stand on one spot (a "*" under a "***"): the star is right when any
                # text of Origin's at that x is where it is drawn
                errs = []
                for o in hit:
                    cx = (o["left"] + o["width"] / 2) / page["width"]
                    edge = o["top"] if star["anchor"] == "tc" else o["top"] + o["height"]
                    errs.append((abs(px - cx), abs(py - edge / page["height"])))
                if not any(ex <= TOL_X and ey <= TOL_Y for ex, ey in errs):
                    out["wrong"] += 1
                    print(f"WRONG {fig['name']} {star}: drawn ({px:.4f}, {py:.4f}) errors {errs}")
    return out


def main(argv: list[str]) -> int:
    home = Path.home() / "origin_specimens_w35" / "page_size_oracle" / "page_size.json"
    oracle_path = Path(argv[1]) if len(argv) > 1 else home
    corpus = (
        Path(argv[2]) if len(argv) > 2
        else Path(__file__).resolve().parents[6] / "test-data" / "origin"
    )
    if not oracle_path.is_file():
        print(f"no oracle at {oracle_path}")
        return 2
    oracle = json.loads(oracle_path.read_text(encoding="utf-8"))
    r = judge(oracle, corpus / "public" if (corpus / "public").is_dir() else corpus)
    print(f"stars judged {r['stars']}, wrong {r['wrong']}, unmatched {r['unmatched']}")
    return 1 if r["wrong"] or r["unmatched"] else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
