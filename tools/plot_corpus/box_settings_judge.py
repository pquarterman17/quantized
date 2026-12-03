"""Judge the box-settings decoder against Origin's own read-back (``box_settings_oracle.py``).

For every box page the oracle recorded (one decoded node block per page, as the decoder demands) the
decoder's value of each setting is compared with the COM read-back of the layer's tree: ``ok``,
``wrong`` (a decoded value that differs: must be 0) or ``unread`` (the decoder claims nothing). Run
over the whole corpus; prints one line per setting and the plots those pages hold.

    uv run python tools/plot_corpus/box_settings_judge.py <oracle json> [<corpus root>]
"""

from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402
from quantized.io.origin_project.opju_stat_box_settings import box_settings  # noqa: E402

_B = "/Histogram/BoxChart/"
_P = "/Histogram/Percentile/"


def truth(layer: dict[str, str]) -> dict[str, object]:
    def num(key: str) -> float:
        return float(layer[key])

    return {
        "whisker": int(num(_B + "WhiskerRange")),
        "box_range": int(num(_B + "BoxRange")),
        "outliers": bool(num(_B + "Outliers")),
        "box_type": int(num(_B + "BoxType")),
        "whisker_coeff": num(_B + "WhiskerCoeff"),
        "mean": bool(num(_P + "EnableMean")),
    }


def judge(oracle: dict[str, object], root: Path) -> tuple[collections.Counter[str], int, int]:
    count: collections.Counter[str] = collections.Counter()
    plots_covered = plots_all = 0
    for rel, row in oracle.items():
        if rel == "_meta" or not isinstance(row, dict) or row.get("status") != "ok":
            continue
        data = (root / rel).read_bytes()
        for page in row["pages"]:
            layers = page["layers"]
            n = sum(len(layer["plots"]) for layer in layers)
            plots_all += n
            span = page_span(data, page["name"])
            got = box_settings(data[span[0] : span[1]], n) if span and len(layers) == 1 else None
            if got is None:
                count["page: nothing read"] += 1
                continue
            plots_covered += n
            want = truth(layers[0]["layer"])
            for key, value in want.items():
                if key not in got:
                    count[f"{key}: unread"] += 1
                elif key == "mean" and got[key] is True and value is True:
                    count[f"{key}: ok"] += 1
                elif got[key] == value:
                    count[f"{key}: ok"] += 1
                else:
                    count[f"{key}: WRONG"] += 1
            if "quantile" in got:
                count["quantile: default read"] += 1
    return count, plots_covered, plots_all


def main(argv: list[str]) -> int:
    oracle = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    root = Path(argv[1]) if len(argv) > 1 else None
    if root is None:
        for parent in Path(__file__).resolve().parents:
            if (parent / "test-data" / "origin").is_dir():
                root = parent / "test-data" / "origin"
                break
    if root is None:
        raise SystemExit("../test-data/origin not found")
    count, covered, total = judge(oracle, root)
    for key in sorted(count):
        print(f"{key:28s} {count[key]}")
    print(f"plots on pages with a read: {covered} of {total}")
    return 1 if any(k.endswith("WRONG") for k in count) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
