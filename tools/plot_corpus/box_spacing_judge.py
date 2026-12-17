"""Judge ``opju_box_spacing`` against Origin's own read-back on every box plot of the owner corpus.

Reads ``box_settings.json`` (``box_settings_oracle.py``: COM ``Spacing/Gap``, ``Overlap`` and
``BoxChart/BoxWidth`` per plot) and decodes the same pages from the saved bytes::

    uv run python tools/plot_corpus/box_spacing_judge.py <box_settings.json> [<corpus root>]

Prints, per field, how many plots agree, are not read and are WRONG (must be 0), and the distinct
non-default values seen (a judge over defaults only proves nothing).
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from quantized.io.origin_project.opju_box_spacing import box_spacing
from quantized.io.origin_project.opju_page_titles import page_span

_FIELDS = (("box_width", "BoxWidth"), ("gap", "Spacing/Gap"), ("overlap", "Spacing/Overlap"))


def _leaf(tree: dict[str, str], tail: str) -> float:
    return float(next(v for k, v in tree.items() if k.endswith(tail)))


def main(argv: list[str]) -> int:
    data: dict[str, Any] = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    root = Path(argv[1] if len(argv) > 1 else "C:/Users/patri/git/test-data/origin")
    seen: Counter[str] = Counter()
    values: dict[str, Counter[float]] = {k: Counter() for k, _ in _FIELDS}
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        raw = (root / rel).read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            plots = [pl for lay in page["layers"] for pl in lay["plots"]]
            got = box_spacing(raw[span[0] : span[1]]) if span else []
            if len(got) != len(plots):
                seen["page_not_read"] += len(plots)
                continue
            for rec, pl in zip(got, plots, strict=True):
                for key, tail in _FIELDS:
                    want = _leaf(pl["tree"], tail)
                    values[key][want] += 1
                    verdict = "unread" if rec is None else "ok" if rec[key] == want else "WRONG"  # type: ignore[literal-required]
                    seen[f"{key}_{verdict}"] += 1
    for k, v in sorted(seen.items()):
        print(k, v)
    for key, c in values.items():
        print(key, "values", dict(sorted(c.items())))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
