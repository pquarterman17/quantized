"""Census of public-corpus graph pages that open nothing, with the named reason.

A page "opens nothing" when its imported figure carries no curves, no map, no
ternary, no data marks and no stat layer. Each such page is listed with the
reasons its omitted curves carry (``curve_sheet_omitted``) so a class can be
counted (``plot_type_not_drawn``, ``layer_kind_not_decoded``, ``stat_*``, ...).

Structure only: names and reasons, never cell values. Local corpus only
(``test-data/origin/public``); run with the repo env:

    uv run python tools/plot_corpus/open_nothing_census.py [--json OUT] [--corpus DIR]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

SUFFIXES = {".opj", ".opju"}
DRAWN_KEYS = ("curves", "map", "ternary", "data_marks", "stat_layer")
DETAIL_KEYS = ("plot_type", "kind", "tag", "detail", "layer_kind")


def default_corpus() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        cand = parent / "test-data" / "origin" / "public"
        if cand.is_dir():
            return cand
    raise SystemExit("no test-data/origin/public beside the checkout")


def empty_pages(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """The figures of one import payload that draw nothing, with their reasons."""
    out: list[dict[str, Any]] = []
    for i, fig in enumerate(payload.get("figures") or []):
        if any(fig.get(k) for k in DRAWN_KEYS):
            continue
        notes = [n for n in fig.get("curve_sheet_omitted") or [] if isinstance(n, dict)]
        details = {str(n[k]) for n in notes for k in DETAIL_KEYS if n.get(k) is not None}
        out.append(
            {
                "idx": i,
                "name": fig.get("name"),
                "layer": fig.get("layer"),
                "reasons": dict(Counter(str(n.get("reason", "")) for n in notes)),
                "detail": sorted(details),
                "preview": bool(fig.get("saved_preview")),
            }
        )
    return out


def one(path_str: str) -> tuple[str, Any]:
    from quantized.routes.parsers import _import_with_books

    try:
        payload, _ = _import_with_books(Path(path_str))
    except Exception as e:  # noqa: BLE001 - a crash is a datum
        return path_str, {"error": f"{type(e).__name__}: {str(e)[:120]}"}
    return path_str, empty_pages(payload)


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--json", type=Path, default=None)
    ap.add_argument("--jobs", type=int, default=4)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    root = a.corpus or default_corpus()
    files = sorted(str(p) for p in root.rglob("*") if p.suffix.lower() in SUFFIXES and p.is_file())
    result: dict[str, Any] = {}
    with ProcessPoolExecutor(a.jobs) as ex:
        for path, pages in ex.map(one, files):
            result[Path(path).relative_to(root).as_posix()] = pages
    totals: Counter[str] = Counter()
    for rel, pages in result.items():
        if isinstance(pages, dict):
            print(f"ERROR {rel}: {pages['error']}")
            continue
        for p in pages:
            reasons = ",".join(f"{k}x{v}" for k, v in sorted(p["reasons"].items())) or "(none)"
            totals[reasons] += 1
            print(f"{rel} | {p['name']} L{p['layer']} | {reasons} | {p['detail']}")
    print("\nTOTALS", file=sys.stderr)
    for k, v in totals.most_common():
        print(f"{v:4d} {k}", file=sys.stderr)
    if a.json:
        a.json.write_text(json.dumps(result, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
