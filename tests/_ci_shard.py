"""Deterministic CI sharding of the collected suite (no-op unless asked).

``ci.yml`` runs the backend suite as several parallel jobs per interpreter.
Each job collects the WHOLE suite exactly as a plain ``pytest`` run does
(same files, markers and skips: corpus-gated tests skip the same way), then
keeps only the test files assigned to its shard and reports the rest as
deselected. Nothing is skipped and the collection is unchanged; only which
job executes a file changes.

Enable with ``QZ_PYTEST_SHARD=<index>/<count>`` (1-based). Files are assigned
whole, by longest-processing-time-first over recorded per-file durations
(``tools/ci/pytest_durations.json``); a file missing from that record (a new
test file) gets the median weight, so a stale record only costs balance,
never coverage. The assignment depends only on the collected file set, so
every xdist worker of a shard computes the same split.

``QZ_PYTEST_SHARD_REPORT=<dir>`` additionally writes one JSON per process
(``collected``/``selected`` counts and a digest of the collected node ids)
so the CI aggregator can prove the shards together ran every collected test.
"""

from __future__ import annotations

import hashlib
import json
import os
import statistics
from pathlib import Path

import pytest

_REPO = Path(__file__).resolve().parent.parent
DURATIONS = _REPO / "tools" / "ci" / "pytest_durations.json"


def parse_shard(spec: str) -> tuple[int, int]:
    index_text, sep, count_text = spec.partition("/")
    if not sep:
        raise pytest.UsageError(f"QZ_PYTEST_SHARD must be <index>/<count>, got {spec!r}")
    index, count = int(index_text), int(count_text)
    if count < 1 or not 1 <= index <= count:
        raise pytest.UsageError(f"QZ_PYTEST_SHARD out of range: {spec!r}")
    return index, count


def assign(files: list[str], weights: dict[str, float], count: int) -> dict[str, int]:
    """Map each file to a 0-based shard: LPT over weights, ties broken by name."""
    known = [weights[f] for f in files if f in weights]
    default = statistics.median(known) if known else 1.0
    loads = [0.0] * count
    out: dict[str, int] = {}
    for name in sorted(files, key=lambda f: (-weights.get(f, default), f)):
        target = min(range(count), key=lambda i: (loads[i], i))
        loads[target] += weights.get(name, default)
        out[name] = target
    return out


def _file_of(item: pytest.Item) -> str:
    return item.nodeid.split("::", 1)[0]


def _load_weights() -> dict[str, float]:
    if not DURATIONS.is_file():
        return {}
    data = json.loads(DURATIONS.read_text(encoding="utf-8"))
    return {str(k): float(v) for k, v in data.items()}


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    spec = os.environ.get("QZ_PYTEST_SHARD", "").strip()
    if not spec:
        return
    index, count = parse_shard(spec)
    files = sorted({_file_of(item) for item in items})
    owner = assign(files, _load_weights(), count)
    keep = [item for item in items if owner[_file_of(item)] == index - 1]
    drop = [item for item in items if owner[_file_of(item)] != index - 1]
    collected = len(items)
    digest = hashlib.sha256("\n".join(sorted(i.nodeid for i in items)).encode()).hexdigest()
    if drop:
        config.hook.pytest_deselected(items=drop)
    items[:] = keep

    report_dir = os.environ.get("QZ_PYTEST_SHARD_REPORT", "").strip()
    if report_dir:
        worker = os.environ.get("PYTEST_XDIST_WORKER", "main")
        path = Path(report_dir) / f"shard-{index}-of-{count}-{worker}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "shard": index,
            "count": count,
            "collected": collected,
            "selected": len(keep),
            "files": sum(1 for f in files if owner[f] == index - 1),
            "collected_digest": digest,
        }
        path.write_text(json.dumps(payload, indent=1), encoding="utf-8")
