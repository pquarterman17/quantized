"""Prove a sharded backend run executed every collected test (CI aggregator).

Each ``backend-tests`` shard job uploads the JSON reports written by
``tests/_ci_shard.py`` (one per pytest process). This script, run by the
``backend (<os>, <python>)`` aggregator job, fails unless:

- every shard ``1..count`` reported,
- every process collected the same suite (same count and node-id digest),
- the processes of one shard agree on their selection, and
- the shards' selections add up to exactly the collected count.

Usage: ``python tools/ci/check_shards.py <report-dir> <count>``
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def check(report_dir: Path, count: int) -> list[str]:
    errors: list[str] = []
    paths = sorted(report_dir.rglob("*.json"))
    reports = [json.loads(p.read_text(encoding="utf-8")) for p in paths]
    if not reports:
        return [f"no shard reports under {report_dir}"]
    digests = {r["collected_digest"] for r in reports}
    collected = {r["collected"] for r in reports}
    if len(digests) != 1 or len(collected) != 1:
        errors.append(f"shards collected different suites: counts={sorted(collected)}")
    per_shard: dict[int, set[int]] = {}
    for r in reports:
        if r["count"] != count:
            errors.append(f"report for shard {r['shard']}/{r['count']}, expected /{count}")
        per_shard.setdefault(int(r["shard"]), set()).add(int(r["selected"]))
    missing = sorted(set(range(1, count + 1)) - set(per_shard))
    if missing:
        errors.append(f"missing shard reports: {missing}")
    for shard, selected in sorted(per_shard.items()):
        if len(selected) != 1:
            errors.append(f"shard {shard}: processes disagree on selection {sorted(selected)}")
    total = sum(min(s) for s in per_shard.values())
    expected = min(collected)
    for shard, selected in sorted(per_shard.items()):
        print(f"shard {shard}/{count}: {min(selected)} tests")
    print(f"selected across shards: {total}; collected: {expected}")
    if total != expected:
        errors.append(f"shards ran {total} tests but {expected} were collected")
    return errors


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__)
        return 2
    errors = check(Path(argv[1]), int(argv[2]))
    for err in errors:
        print(f"ERROR: {err}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
