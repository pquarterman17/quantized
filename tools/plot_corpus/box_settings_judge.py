"""Judge the box-settings decoder against Origin's own read-back (``box_settings_oracle.py``).

Every box plot of the oracle is compared, setting by setting, with what the decoder reads for its
LAYER (all plots of a layer share the layer's ``_BCO2``): ``equal``, ``DIFFERENT`` (must be 0) or
``not read`` (the decoder claims nothing; each is listed with its reason). Counts are PLOTS.

    uv run python tools/plot_corpus/box_settings_judge.py <oracle json> [<corpus root>]
"""

from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402
from quantized.io.origin_project.opju_stat_box_settings import page_box_layers  # noqa: E402

_B = "/Histogram/BoxChart/"
_P = "/Histogram/Percentile/"
_SYMBOLS = {"EnableMin": "min", "Enable1": "p1", "Enable99": "p99", "EnableMax": "max"}


def truth(layer: dict[str, str]) -> dict[str, object]:
    def num(key: str) -> float:
        return float(layer[key])

    symbols = sorted(
        [n for k, n in _SYMBOLS.items() if num(_P + k)]
        + (["median"] if num(_P + "EnableMedian") else [])
    )
    return {
        "whisker": int(num(_B + "WhiskerRange")),
        "box_range": int(num(_B + "BoxRange")),
        "whisker_coeff": num(_B + "WhiskerCoeff"),
        "outliers": bool(num(_B + "Outliers")),
        "box_type": int(num(_B + "BoxType")),
        "box_style": int(num(_B + "BoxStyle")),
        "mean": bool(num(_P + "EnableMean")),
        "symbols": symbols,
        "symbol_size": num(_P + "Size"),
        "data_width": None if -1e-200 < num(_B + "DataWidth") < 0 else num(_B + "DataWidth"),
    }


def judge(oracle: dict[str, object], root: Path) -> tuple[collections.Counter[str], list[str], int]:
    count: collections.Counter[str] = collections.Counter()
    notes: list[str] = []
    total = 0
    for rel, row in oracle.items():
        if rel == "_meta" or not isinstance(row, dict) or row.get("status") != "ok":
            continue
        data = (root / rel).read_bytes()
        for page in row["pages"]:
            span = page_span(data, page["name"])
            read = page_box_layers(data, span) if span else None
            for layer in page["layers"]:
                n = len(layer["plots"])
                total += n
                i = layer["index"]
                got = read[i] if read is not None and i < len(read) else None
                if got is None:
                    count["layer not read (plots)"] += n
                    notes.append(f"{rel.rsplit('/', 1)[-1]} {page['name']} layer {i}: not read")
                    continue
                for key, value in truth(layer["layer"]).items():
                    ok = key in got and (
                        got[key] is None
                        if key == "data_width" and value is None
                        else abs(float(got[key]) - float(value)) < 1e-9  # type: ignore[arg-type]
                        if key in ("whisker_coeff", "symbol_size", "data_width")
                        else sorted(got[key]) == value
                        if key == "symbols"
                        else got[key] == value
                    )
                    count[f"{key}: {'equal' if ok else 'DIFFERENT'} (plots)"] += n
                    if not ok:
                        notes.append(f"{page['name']} layer {i}: {key} {got.get(key)} vs {value}")
                count["quantile: default read (plots)"] += n if got.get("quantile") else 0
    return count, notes, total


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
    count, notes, total = judge(oracle, root)
    for key in sorted(count):
        print(f"{key:36s} {count[key]}")
    for note in notes[:20]:
        print("  ", note)
    print(f"plots judged: {total}")
    return 1 if any("DIFFERENT" in k for k in count) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
