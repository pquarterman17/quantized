"""Does the SAVED file hold a layer's rug flags? Reload each ``rugs_w35.py`` specimen and read back.

A rug flag the file does not carry would read 0 after a reload whatever was saved, so a reload that
reads the saved value back proves the file holds it (and where it is not, the setting is not a
file fact at all). Loads a COPY of each ``specimen.opju`` in an owned ``Origin.Application`` (never
the original), layer 0 of the page, and prints the layer's ``Rugs`` ``Show`` nodes. Run after
``rugs_w35.py``; ``--out`` is that script's output directory.

    uv run --no-project --with pywin32 python tools/plot_corpus/rugs_reload_w35.py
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

from names_w52 import start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "rugs"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    names = sorted(d.name for d in args.out.iterdir() if (d / "specimen.opju").exists())
    rows: dict[str, Any] = {}
    scratch = args.out / "_reload"
    scratch.mkdir(exist_ok=True)
    s = start(scratch)
    try:
        for name in names:
            copy = scratch / f"{name}.opju"
            shutil.copyfile(args.out / name / "specimen.opju", copy)
            with s.deadline(120):
                s.app.NewProject()
                if not s.app.Load(str(copy.resolve())):
                    rows[name] = {"error": "Load returned false"}
                    continue
                page = str(s.lts('"%H"'))
                s.lt(f"win -a {page}; page.active = 1; layer -c;")
                got = tree(s, page, -1, "Rugs", scratch)
                shown = {k.split("Rugs/")[-1]: v for k, v in got.items() if k.endswith("/Show")}
                rows[name] = shown
            print(name, rows[name], flush=True)
    finally:
        s.close()
    (args.out / "reload.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    shutil.rmtree(scratch, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
