"""Which byte of a ``.opju`` column record changes with the number format (wave 52).

Reads the specimens ``names_w52.py numfmt`` saved (one workbook per variant, identical but for
column B's number format), expands every column record with the importer's own unpacker
(``opju_column_fixed.expand_record``: the sparse stream, so the compared bytes are the UNPACKED
ones), and prints, per variant, the offsets where column B (the changed column) and column C (the
untouched negative control) differ from the control file's.

    uv run python tools/plot_corpus/names_w52_numfmt.py [--dir <specimen folder>/numfmt]

Pure reader: no Origin, nothing written.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from quantized.io.origin_project.opju_column_fixed import expand_record, record_name
from quantized.io.origin_project.opju_figure_curves import column_id_records, opju_pages

LEN = 180  # the field area of the record (past it the stream runs into the next object)


def records(path: Path) -> dict[str, bytes]:
    """Expanded record per column short name (``A``, ``B``, ``C``) of the one book."""
    b = path.read_bytes()
    pages = opju_pages(b)
    bounds = [*pages, (len(b), "")]
    out: dict[str, bytes] = {}
    for (start, _book), (end, _next) in zip(bounds, bounds[1:], strict=False):
        for off, _cid, _fields in column_id_records(b, start, end):
            got = expand_record(b, off, LEN, partial=True)
            if got is None:
                continue
            buf, lit, _src = got
            name = record_name(buf, lit)
            if name in ("A", "B", "C"):
                out[name] = buf
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dir", type=Path, default=Path("C:/Users/patri/origin_specimens_w52/numfmt"))
    args = ap.parse_args()
    read = json.loads((args.dir / "readback.json").read_text(encoding="utf-8"))
    ctl = records(args.dir / "ctl.opju")
    print("control columns", sorted(ctl), {k: len(v) for k, v in ctl.items()})
    for name, row in read.items():
        if name == "ctl":
            continue
        got = records(args.dir / f"{name}.opju")
        line = []
        for col in ("B", "C"):
            if col not in got or col not in ctl:
                line.append(f"{col}: missing")
                continue
            diff = [
                (i, ctl[col][i], got[col][i])
                for i in range(min(len(ctl[col]), len(got[col])))
                if ctl[col][i] != got[col][i]
            ]
            line.append(
                f"{col}: " + (", ".join(f"[{i}] {a:#04x}->{b:#04x}" for i, a, b in diff) or "same")
            )
        print(
            f"{name:9s} subformat={row['subformat']:.0f} digits={row['digits']:.0f} "
            f"mode={row['digitMode']:.0f} | " + " | ".join(line)
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
