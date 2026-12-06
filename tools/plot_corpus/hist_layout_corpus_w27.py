"""Origin's own layout of the corpus' multi-column histogram pages (``origin-decodes2`` lane).

Loads a COPY of one corpus project in an owned ``Origin.Application`` (nothing is saved, the corpus
file is never opened for writing) and, for each page named, writes every layer's ``Stack`` /
``Histogram`` nodes, plot 1's ``Spacing`` leaves and the whole trees, so the pages whose saved
previews differ (SOP_meas Graph7 / 8 / 16 side by side, Graph9 overlaid, Graph21 stacked) can be
told from Origin's own state.

    uv run --no-project --with pywin32 python tools/plot_corpus/hist_layout_corpus_w27.py \
        --file <project.opju> --pages Graph7 Graph8 --out <dir in ~/origin_specimens_w27>
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import export, fwd, start  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def tree(s: Any, page: str, il: int, ip: int, key: str, dest: Path) -> dict[str, str]:
    """Leaves of plot ``ip`` (``-1``: the layer) of layer ``il`` whose path contains ``key``
    (``names_w52.tree`` always reads layer 0)."""
    f = dest / "_tree.txt"
    if s.ltn(f'qz_nm_dump("{page}", {il}, {ip}, "{key}", "{fwd(f)}")') != 1:
        return {}
    out: dict[str, str] = {}
    for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
        k, _, v = line.partition("=")
        out[k] = v
    return out


KEYS = ("/Stack/", "/Histogram/AutoBin", "/Histogram/Bin", "/Histogram/DataHeight")
PLOT_KEYS = ("Spacing", "Style", "Increment", "Line/LineSymbolOrder")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--file", type=Path, required=True)
    ap.add_argument("--pages", nargs="+", required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    dst = args.out / "copy.opju"
    shutil.copyfile(args.file, dst)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        with s.deadline(400):
            s.app.NewProject()
            if not s.app.Load(str(dst.resolve())):
                raise SystemExit("Load returned false")
            for page in args.pages:
                s.lt(f"win -a {page};")
                n = int(s.ltn("page.nlayers") or 0)
                row: dict[str, Any] = {"nlayers": n}
                for li in range(n):
                    s.lt(f"page.active = {li + 1};")
                    lay = tree(s, page, li, -1, "", args.out)
                    row[f"layer{li}"] = {k: v for k, v in lay.items() if any(t in k for t in KEYS)}
                    row[f"layer{li}"]["nplots"] = s.ltn("layer.nplots")
                    row[f"layer{li}"]["full_layer"] = lay
                    p0 = tree(s, page, li, 0, "", args.out)
                    row[f"layer{li}"]["full_plot0"] = p0
                    row[f"layer{li}"]["plot0"] = {
                        k: v for k, v in p0.items() if any(t in k for t in PLOT_KEYS)
                    }
                row["png"] = export(s, page, args.out, page, 900)
                rows[page] = row
                print(page, n, flush=True)
    finally:
        s.close()
    (args.out / "corpus_readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    try:  # Origin may still hold the copy for a moment after it exits
        dst.unlink(missing_ok=True)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
