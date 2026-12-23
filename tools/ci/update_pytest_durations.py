"""Regenerate ``tools/ci/pytest_durations.json`` from CI junit reports.

Each ``backend-tests`` shard uploads its junit XML (artifact
``backend-junit-*``). Download a run's reports and run:

    uv run python tools/ci/update_pytest_durations.py <dir-with-junit-xml>...

Per-file seconds are summed over test cases; when several reports cover the
same file (e.g. two interpreters) the maximum is kept. The record only
balances the shards (``tests/_ci_shard.py``); a stale one never drops tests.
"""

from __future__ import annotations

import json
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).with_name("pytest_durations.json")


def file_seconds(xml_path: Path) -> dict[str, float]:
    totals: dict[str, float] = defaultdict(float)
    for case in ET.parse(xml_path).iter("testcase"):
        classname = case.get("classname", "")
        # junit classname is the dotted module path (+ class): tests.sub.test_x.Cls
        parts = classname.split(".")
        mod = [p for p in parts if not p[:1].isupper()]
        if not mod:
            continue
        rel = "/".join(mod) + ".py"
        if not rel.startswith("tests/"):
            rel = "tests/" + rel
        totals[rel] += float(case.get("time", 0) or 0)
    return totals


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    merged: dict[str, float] = {}
    for root in argv[1:]:
        for xml_path in sorted(Path(root).rglob("*.xml")):
            for name, secs in file_seconds(xml_path).items():
                merged[name] = max(merged.get(name, 0.0), secs)
    if not merged:
        print("no junit test cases found; the record is left unchanged")
        return 1
    repo = Path(__file__).resolve().parents[2]
    kept = {k: round(v, 2) for k, v in sorted(merged.items()) if (repo / k).is_file()}
    OUT.write_text(json.dumps(kept, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {len(kept)} files ({sum(kept.values()):.0f}s) to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
