"""List every corpus graph layer whose axis SCALE TYPE (ledger F-807) is not linear / log10.

Reads the layer record of every anchor of every ``.opju`` under ``../test-data/origin`` (bytes
55/56 for X, 98/99 for Y: ``byte 56 + 1`` is Origin's ``layer.x.type``), says whether the importer
decodes the layer (``opju_layer_record.layer_record``) and what the importer then reports
(``scale_type``). Pure reader; never writes inside the repo.

    uv run python tools/plot_corpus/axis_scale_census.py [--json OUT]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_scale_judge import layers_of  # noqa: E402
from axis_title_oracle import SKIP_DIRS, find_corpus  # noqa: E402

from quantized.io.origin_project.opju_scale_type import SCALE_NAMES  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--json", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = find_corpus()
    rows: list[dict[str, object]] = []
    tally: Counter[tuple[str, int]] = Counter()
    for p in sorted(root.rglob("*.opju")):
        rel = p.relative_to(root)
        if SKIP_DIRS & set(rel.parts[:-1]):
            continue
        try:
            recs = layers_of(p.read_bytes())
        except Exception:  # noqa: BLE001
            continue
        for name, layer, buf in recs:
            for ax, off in (("x", 55), ("y", 98)):
                code = buf[off + 1] + 1
                tally[(ax, code)] += 1
                if code > 2:
                    rows.append({
                        "file": rel.as_posix(), "page": name, "layer": layer, "axis": ax,
                        "type": code, "name": SCALE_NAMES.get(code, "?"), "flag": buf[off],
                    })
    for k, v in sorted(tally.items()):
        print("axis", k[0], "type", k[1], ":", v)
    for r in rows:
        print(r["file"], r["page"], r["layer"], r["axis"], r["type"], r["name"])
    if args.json:
        args.json.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
