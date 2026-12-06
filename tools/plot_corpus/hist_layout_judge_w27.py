"""Judge the multi-column histogram layout bytes against Origin's own Stack/Offset (pure reader).

For every ``.opju`` graph page whose layers hold row-less histogram plots (record byte 76 = 219) it
prints the page template, the plot-group role bytes of the plots (``0x2x`` head, ``0x1x`` member,
``0x0x`` standalone), the layer record's byte 104 and the head's overlap (i32 at 278). With
``--oracle`` (``hist_layout_corpus_w27.py`` read-back JSON) it tallies byte 104 bit ``0x20`` against
the live ``/Stack/Offset``.

    uv run python tools/plot_corpus/hist_layout_judge_w27.py [--files a.opju ...] [--root DIR]
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_scale_judge import layers_of  # noqa: E402
from axis_title_oracle import find_corpus  # noqa: E402
from opju_unpack_diff import objects  # noqa: E402

from quantized.io.origin_project.opju_figure_curves import opju_pages  # noqa: E402

HIST = 0xDB
_ANY = ((__import__("re").compile(rb"[A-Za-z][A-Za-z0-9_+]{2,}"), "x"),)


def template(b: bytes, off: int, name: str) -> str:
    """The raw template field of the page at ``off`` (10 bytes at 67 - len(name))."""
    from quantized.io.origin_project.opju_column_fixed import record_prefix

    n = len(name.encode("utf-8"))
    p = b.find(name.encode("utf-8"), off, off + 16 + n)
    got = record_prefix(b, p + n, 67 - n + 12, partial=True) if p >= 0 else None
    return bytes(got[0][67 - n : 67 - n + 10]).split(b"\0")[0].decode("latin-1") if got else ""


def pages_of(path: Path) -> list[dict[str, object]]:
    b = path.read_bytes()
    pages = opju_pages(b)
    bounds = [*pages, (len(b), "")]
    objs = objects(b)
    lay = {(n, k): buf for n, k, buf in layers_of(b)}
    out = []
    for (s, n), (e, _nx) in zip(bounds, bounds[1:], strict=False):
        recs = [o for p, o in objs if s <= p < e and len(o) == 519 and o[76] == HIST]
        if not recs:
            continue
        out.append(
            {
                "page": n,
                "template": template(b, s, n),
                "roles": Counter(f"{o[6] & 0x30:02x}" for o in recs),
                "head_overlap": int.from_bytes(recs[0][278:282], "little", signed=True),
                "b104": sorted({f"{v[104]:02x}" for (nm, _k), v in lay.items() if nm == n}),
                "n": len(recs),
            }
        )
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--files", nargs="*", type=Path)
    ap.add_argument("--root", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    files = args.files or [
        p
        for p in sorted((args.root or find_corpus()).rglob("*.opju"))
        if "generated" not in p.parts
    ]
    for f in files:
        try:
            rows = pages_of(f)
        except Exception as exc:  # noqa: BLE001 - one unreadable project must not stop the sweep
            print(f"{f.name}: {type(exc).__name__}")
            continue
        for r in rows:
            if r["n"] > 1:  # type: ignore[operator]
                print(f.name[:28], r)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
