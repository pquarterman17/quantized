"""Judge ``opju_box_cap`` against Origin's own read-back on every box plot of the owner corpus.

Reads ``box_settings.json`` (``box_settings_oracle.py``: COM ``Groups/All/BoxChart/BoxWidth`` and
``Lines/WhiskerCapsLength`` per plot) and decodes the same plots from the saved bytes::

    uv run python tools/plot_corpus/box_width_judge.py <box_settings.json> [<corpus root>]

Prints, per class, how many plots agree, how many are not read (fail closed) and how many are
WRONG (must be 0).
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from quantized.io.origin_project.opju_box_cap import box_widths, cap_is_unset
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

UNSET = "-1.23456789e-300"


def _leaf(tree: dict[str, str], tail: str) -> str | None:
    return next((v for k, v in tree.items() if k.endswith(tail)), None)


def _verdict(got: object, want: object) -> str:
    return "unread" if got is None else "ok" if got == want else "WRONG"


def main(argv: list[str]) -> int:
    data: dict[str, Any] = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    root = Path(argv[1] if len(argv) > 1 else "C:/Users/patri/git/test-data/origin")
    seen: Counter[str] = Counter()
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        raw = (root / rel).read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            plots = [pl for lay in page["layers"] for pl in lay["plots"]]
            if span is None:
                seen["page_missing"] += len(plots)
                continue
            region = raw[span[0] : span[1]]
            widths = box_widths(region)
            chunks = _plot_chunks(region)
            for i, pl in enumerate(plots):
                want_w = int(float(_leaf(pl["tree"], "BoxWidth") or -1))
                got_w = widths[i] if len(widths) == len(plots) else None
                seen["width_" + _verdict(got_w, want_w)] += 1
                unset = _leaf(pl["tree"], "WhiskerCapsLength") == UNSET
                got_c = cap_is_unset(chunks[i]) if len(chunks) == len(plots) else None
                seen["cap_" + _verdict(got_c, unset)] += 1
    for k, v in sorted(seen.items()):
        print(k, v)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
