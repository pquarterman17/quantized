"""Which bytes of a ``.opju`` column record change with a Date / Time display pattern (wave 26).

Reads the specimens ``date_pattern_w26.py`` saved (one book per variant, identical but for column
B's ``wks.col2.format`` and ``subformat``; column C is the untouched negative control), expands
every column record with the importer's own unpacker (``names_w52_numfmt.records``) and prints,
per variant, the offsets where column B and C differ from ``ctl.opju``'s. Pure reader.

    uv run python tools/plot_corpus/date_pattern_diff.py <specimen folder> [--pattern 'f4_s*']
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52_numfmt import records  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("dir", type=Path)
    ap.add_argument("--pattern", default="f*_s*")
    args = ap.parse_args(argv)
    read = json.loads((args.dir / "readback.json").read_text(encoding="utf-8"))
    ctl = records(args.dir / "ctl.opju")
    ctl2 = records(args.dir / "ctl2.opju")
    print(
        "save noise (ctl vs ctl2):",
        {c: [i for i in range(len(ctl[c])) if ctl[c][i] != ctl2[c][i]] for c in "BC"},
    )
    for f in sorted(args.dir.glob(args.pattern + ".opju"), key=lambda p: (len(p.stem), p.stem)):
        got = records(f)
        row = read[f.stem]
        line = []
        for col in ("B", "C"):
            diff = [
                (i, ctl[col][i], got[col][i])
                for i in range(min(len(ctl[col]), len(got[col])))
                if ctl[col][i] != got[col][i]
            ]
            line.append(
                f"{col}: " + (", ".join(f"[{i}] {a:#04x}->{b:#04x}" for i, a, b in diff) or "same")
            )
        print(
            f"{f.stem:8s} sub={row['readback']['subformat']:.0f} {row['cells'][0]!r:30.30} | "
            + " | ".join(line)
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
