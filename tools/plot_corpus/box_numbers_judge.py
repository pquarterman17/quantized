"""Judge the app's box statistics against Origin's own numbers (``box_numbers_oracle.py``).

For every box plot of the 670 whose numbers Origin reports, the rule the import seeds from the
decoder's read of the plot's layer is run through the app's ``box_stats`` on
Origin's own data values, and the result is compared with Origin's (relative 1e-9):

* quartiles and median: Origin's ``ocmath_percentiles`` (method 0, EDF averaged, Origin's default)
  at 25, 50, 75; ``equal`` / ``DIFFERENT``;
* whisker ends and outlier count: Origin does not report them, so the expectation is the whisker
  rule applied to ORIGIN's percentiles, mean, SD, SEM, min, max and the same data. The drawn ends
  are covered by the picture check, not here; this says the app does not drift from Origin's
  numbers once the rule is known. A plot whose whisker setting the decoder did not read is
  ``not judged``; so is a plot whose quantile rule the decoder did not read (the import keeps the
  linear default and says so).

Two steps, because the rule is the one the TypeScript import seeds (``boxRuleSeed`` through
``cleanBoxRule``, a coefficient left out where it is the default), not one rebuilt here::

    box_numbers_judge.py <box_numbers.json> [<corpus>] --dump-reads <reads.json>
    (a vitest runs boxRuleSeed on each read into <seeded.json>, one rule per layer key)
    box_numbers_judge.py <box_numbers.json> [<corpus>] --seeded <seeded.json>
"""

from __future__ import annotations

import collections
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from quantized.calc.statplots import box_stats  # noqa: E402
from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402
from quantized.io.origin_project.opju_stat_box_settings import page_box_layers  # noqa: E402

TOL = 1e-9
_PCT = {1: (10, 90), 2: (5, 95), 3: (1, 99)}  # Origin's whisker enum -> percentile pair


def expected_rule(got: dict[str, Any]) -> dict[str, Any] | None:
    """What the decoded setting MEANS, with its coefficient written out (never a default):
    None when the whisker setting was not read or is not one the stage maps."""
    w, k = got.get("whisker"), float(got.get("whisker_coeff", 1.5))
    if w == 6:
        return {"whisker": "iqr", "k": k}
    if w == 4 or w == 5:
        return {"whisker": "sd" if w == 4 else "se", "k": k}
    if w == 7:
        return {"whisker": "range"}
    if w == 0:
        return {"whisker": "none"}
    if w in _PCT:
        return {"whisker": "pct", "lo": _PCT[w][0], "hi": _PCT[w][1]}
    return None


def close(a: float, b: float) -> bool:
    return abs(a - b) <= TOL * max(1.0, abs(a), abs(b))


def expected(plot: dict[str, Any], rule: dict[str, Any]) -> tuple[float, float, int]:
    """Whisker ends and outlier count from Origin's own numbers and the rule."""
    p0, s = plot["pct"]["0"], plot["stats"]
    v = np.asarray(plot["values"], dtype=float)
    kind, k = rule["whisker"], rule.get("k", 0.0)
    q1, q3 = p0["25"], p0["75"]
    if kind == "none":
        return q1, q3, 0
    if kind == "range":
        return s["min"], s["max"], 0
    if kind == "pct":
        lo, hi = p0[str(rule["lo"])], p0[str(rule["hi"])]
    elif kind in ("sd", "se"):
        half = k * (s["sd"] if kind == "sd" else s["sem"])
        lo, hi = s["mean"] - half, s["mean"] + half
    else:
        iqr = q3 - q1
        below, above = v[v >= q1 - k * iqr], v[v <= q3 + k * iqr]
        lo = float(below.min()) if below.size else q1
        hi = float(above.max()) if above.size else q3
    return lo, hi, int(((v < lo) | (v > hi)).sum())


def layer_key(rel: str, page: str, layer: int) -> str:
    return f"{rel}|{page}|{layer}"


def layer_reads(numbers: dict[str, Any], root: Path) -> dict[str, dict[str, Any] | None]:
    """The decoder's ``stat_box`` read of every judged layer (what the import hands the app)."""
    out: dict[str, dict[str, Any] | None] = {}
    for rel, row in numbers.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        data = (root / rel).read_bytes()
        for page in row["pages"]:
            span = page_span(data, page["name"])
            read = page_box_layers(data, span) if span else None
            for layer in page["layers"]:
                i = layer["index"]
                out[layer_key(rel, page["name"], i)] = (
                    read[i] if read is not None and i < len(read) else None
                )
    return out


def judge(
    numbers: dict[str, Any], reads: dict[str, Any], seeded: dict[str, Any]
) -> tuple[Any, list[str]]:
    """``seeded``: per layer, the rule ``boxRuleSeed`` returns for its read (null = the default),
    exactly as the import hands it to the stage, coefficient left out where it is the default."""
    count: collections.Counter[str] = collections.Counter()
    notes: list[str] = []
    for rel, row in numbers.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            for layer in page["layers"]:
                i = layer["index"]
                key = layer_key(rel, page["name"], i)
                got = reads.get(key)
                meaning = expected_rule(got) if got else None
                for plot in layer["plots"]:
                    tag = f"{rel.rsplit('/', 1)[-1]} {page['name']} L{i} plot {plot['index']}"
                    if (
                        got is None
                        or meaning is None
                        or key not in seeded
                        or not plot["values"]
                        or not plot["pct"].get("0")
                    ):
                        count["not judged"] += 1
                        notes.append(f"{tag}: not judged")
                        continue
                    if not got.get("quantile"):
                        # the quantile rule was not read: the import keeps today's linear default
                        # and says so in fidelity; the numbers are Origin's EDF-averaged ones
                        count["not judged (quantile rule not read; linear kept, noted)"] += 1
                        notes.append(f"{tag}: not judged (quantile rule not read)")
                        continue
                    rule = seeded[key] or {}
                    bs = box_stats(np.asarray(plot["values"]), rule=rule)
                    p0 = plot["pct"]["0"]
                    lo, hi, nout = expected(plot, meaning)
                    checks = {
                        "q1": close(bs["q1"], p0["25"]),
                        "median": close(bs["median"], p0["50"]),
                        "q3": close(bs["q3"], p0["75"]),
                        "whisker lo": close(bs["whislo"], lo),
                        "whisker hi": close(bs["whishi"], hi),
                        "outliers": len(bs["fliers"]) == nout,
                    }
                    # a degenerate SD (n = 1) is NaN in Origin and 0 half-width in the app
                    if plot["n"] < 2 and meaning["whisker"] in ("sd", "se"):
                        checks["whisker lo"] = checks["whisker hi"] = True
                    bad = [k for k, ok in checks.items() if not ok]
                    count["equal" if not bad else "DIFFERENT"] += 1
                    for k, ok in checks.items():
                        count[f"{k}: {'equal' if ok else 'DIFFERENT'}"] += 1
                    count[f"whisker {meaning['whisker']} (plots)"] += 1
                    if bad:
                        notes.append(f"{tag}: {', '.join(bad)} (rule {meaning['whisker']})")
    return count, notes


def main(argv: list[str]) -> int:
    """``--dump-reads FILE`` writes the decoder's read of every layer (input of the seeding
    step, ``boxRuleSeed`` run by a vitest); ``--seeded FILE`` judges with the rules it returned."""
    flags = {a: argv[i + 1] for i, a in enumerate(argv) if a in ("--dump-reads", "--seeded")}
    pos = [a for i, a in enumerate(argv) if a not in flags and (i == 0 or argv[i - 1] not in flags)]
    numbers = json.loads(Path(pos[0]).read_text(encoding="utf-8"))
    root = Path(pos[1]) if len(pos) > 1 else None
    if root is None:
        for parent in Path(__file__).resolve().parents:
            if (parent / "test-data" / "origin").is_dir():
                root = parent / "test-data" / "origin"
                break
    if root is None:
        raise SystemExit("../test-data/origin not found")
    reads = layer_reads(numbers, root)
    if "--dump-reads" in flags:
        Path(flags["--dump-reads"]).write_text(json.dumps(reads), encoding="utf-8")
        print(f"{len(reads)} layers written")
        return 0
    seeded = json.loads(Path(flags["--seeded"]).read_text(encoding="utf-8"))
    count, notes = judge(numbers, reads, seeded)
    for key in sorted(count):
        print(f"{key:36s} {count[key]}")
    for note in notes[:30]:
        print("  ", note)
    return 1 if count["DIFFERENT"] else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
