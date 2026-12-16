"""Judge the mean-line decoder (``opju_box_lines``) against Origin's read-back (F-1300).

Every box LAYER of a ``box_settings_oracle.py`` run: the head plot's COM ``ConnectLine`` leaves
``ShowMeanLine`` / ``MeanWidth`` / ``MeanColor`` against the flag bit and the record the decoder
reads. Counts are layers; ``DIFFERENT`` must be 0.

    uv run python tools/plot_corpus/box_lines_judge.py <oracle json> [<corpus root>]
"""

from __future__ import annotations

import collections
import json
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from quantized.io.origin_project.opju_box_connect import head_stream, layer_heads  # noqa: E402
from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402


def leaf(tree: dict[str, str], name: str) -> float | None:
    for key, val in tree.items():
        if key.endswith("/ConnectLine/" + name):
            try:
                return float(val.split("|")[0])
            except ValueError:
                return None
    return None


def judge(oracle: dict[str, object], root: Path) -> tuple[collections.Counter[str], list[str]]:
    count: collections.Counter[str] = collections.Counter()
    notes: list[str] = []
    for rel, row in oracle.items():
        if rel == "_meta" or not isinstance(row, dict) or row.get("status") != "ok":
            continue
        data = (root / rel).read_bytes()
        for page in row["pages"]:
            span = page_span(data, page["name"])
            if span is None:
                continue
            region = data[span[0] : span[1]]
            heads = layer_heads(region)
            for layer in page["layers"]:
                i = layer["index"]
                at = heads[i] if i < len(heads) else None
                got = head_stream(region, at) if at is not None else None
                if got is None or got[1] < 31 or not layer["plots"]:
                    count["layer not read"] += 1
                    continue
                x, k = got
                tree = layer["plots"][0]["tree"]
                show = leaf(tree, "ShowMeanLine")
                ok = show is not None and bool(x[k + 2] & 1) == bool(show)
                count[f"ShowMeanLine {'equal' if ok else 'DIFFERENT'}"] += 1
                if not ok:
                    notes.append(f"{rel} {page['name']} {i}: show {show} flags {x[k + 2]:#x}")
                    continue
                if not show:
                    continue
                colour, width = struct.unpack_from("<IH", x, k - 31)
                cw, cc = leaf(tree, "MeanWidth"), leaf(tree, "MeanColor")
                w_ok = cw is not None and abs(width / 500 - cw) < 1e-9
                c_ok = cc is not None and (
                    (colour == 0xFFFFFFF7 and cc == -9) or (colour < 2**31 and colour == int(cc))
                )
                count[f"mean width {'equal' if w_ok else 'DIFFERENT'}"] += 1
                count[f"mean colour {'equal' if c_ok else 'DIFFERENT'}"] += 1
                if not (w_ok and c_ok):
                    msg = f"{page['name']} {i}: w {width / 500} vs {cw}, c {colour:#x} vs {cc}"
                    notes.append(msg)
    return count, notes


def main(argv: list[str]) -> int:
    oracle = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    root = (
        Path(argv[1])
        if len(argv) > 1
        else next(
            p / "test-data" / "origin"
            for p in Path(__file__).resolve().parents
            if (p / "test-data" / "origin").is_dir()
        )
    )
    count, notes = judge(oracle, root)
    for key in sorted(count):
        print(f"{key:28s} {count[key]}")
    for note in notes[:20]:
        print("  ", note)
    return 1 if any("DIFFERENT" in k for k in count) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
