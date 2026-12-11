"""Every public-corpus graph page that draws nothing, by how it is reported.

Three kinds (structure only: names and reasons, never cell values):

- ``filtered``: a decoded layer dropped by the actionability gate
  (``origin_fidelity.filtered_figures``: no bound curves or source hint);
- ``unrecovered``: a graph page Origin lists that no figure was recovered for
  (``origin_fidelity.unrecovered_graphs``);
- ``omitted``: a figure that stays but draws nothing, with the reasons its
  omitted curves carry (``open_nothing_census.py``'s set).

The JSON is the work list for ``empty_pages_oracle.py`` (one Origin COM
read-back per project). Local corpus only:

    uv run python tools/plot_corpus/empty_pages_census.py --json OUT [--corpus DIR]
"""

from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from open_nothing_census import SUFFIXES, default_corpus, empty_pages  # noqa: E402


def one(path_str: str) -> tuple[str, Any]:
    from quantized.routes.parsers import _import_with_books

    try:
        payload, _ = _import_with_books(Path(path_str))
    except Exception as e:  # noqa: BLE001 - a crash is a datum
        return path_str, {"error": f"{type(e).__name__}: {str(e)[:120]}"}
    fid = payload.get("origin_fidelity") or {}
    return path_str, {
        "filtered": [
            {k: f.get(k) for k in ("index", "name", "layer", "reason")}
            for f in fid.get("filtered_figures") or []
        ],
        "unrecovered": [dict(g) for g in fid.get("unrecovered_graphs") or []],
        "omitted": empty_pages(payload),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--json", type=Path, required=True)
    ap.add_argument("--jobs", type=int, default=4)
    a = ap.parse_args()
    root = a.corpus or default_corpus()
    files = sorted(str(p) for p in root.rglob("*") if p.suffix.lower() in SUFFIXES and p.is_file())
    result: dict[str, Any] = {}
    with ProcessPoolExecutor(a.jobs) as ex:
        for path, res in ex.map(one, files):
            result[Path(path).relative_to(root).as_posix()] = res
    a.json.write_text(json.dumps(result, indent=1), encoding="utf-8")
    counts = {"filtered": 0, "unrecovered": 0, "omitted": 0}
    for res in result.values():
        for k in counts:
            counts[k] += len(res.get(k, [])) if isinstance(res, dict) else 0
    print(counts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
