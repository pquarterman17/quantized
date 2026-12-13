"""A layer's ``Axes`` format tree, read FROM ORIGIN, beside its ``_cart_object`` bytes (F-1015).

``Origin.Application`` only (``OriginSession``: one instance, killed by its exact PID; a COPY of
the file is loaded, nothing is saved). For every graph page of the given corpus files and every
layer it records the leaves under ``/Page/Layers/All/Axes/`` (``qz_box.c`` ``qz_bx_layer``, mode 1:
every leaf, values cut at 200 characters). The file side (:mod:`cart_axes_file`) reads the same
layers' unpacked objects; ``cart_axes_judge.py`` lines the two up.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/cart_axes_oracle.py --out <scratch dir> "<corpus-relative file>" ...

Output ``<out>/cart_axes/axes.json``: ``{file: {page: [{leaf path: value}, ...per layer]}}``.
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

from axis_title_oracle import DEADLINE, find_corpus  # noqa: E402
from box_settings_oracle import read_layer_tree  # noqa: E402
from stat_right_y_oracle import fwd, new_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

AXES = "/Page/Layers/All/Axes/"


def read_page(s: Any, name: str, tmp: Path) -> list[dict[str, str]]:
    s.lt(f"win -a {name};")
    layers: list[dict[str, str]] = []
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {name}; page.active = {li + 1};")
        lf = tmp / "layer.txt"
        s.ltn(f'qz_bx_layer("{name}", {li}, "{fwd(lf)}", 1, 0)')
        tree = read_layer_tree(lf)
        layers.append({k[len(AXES) :]: v for k, v in tree.items() if k.startswith(AXES)})
    return layers


def read_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed"}
        pages = s.app.GraphPages  # the COM collection, not a LabTalk string (F-994)
        names = [pages.Item(i).Name for i in range(pages.Count)]
        return {"status": "ok", "pages": {n: read_page(s, n, tmp) for n in names}}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("files", nargs="+", help="corpus-relative .opju paths")
    args = ap.parse_args(argv)
    refuse_out(args.out)
    out = args.out / "cart_axes"
    tmp = out / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    root = find_corpus()
    result: dict[str, Any] = {}
    s = new_session(out)
    try:
        for rel in args.files:
            with s.deadline(DEADLINE):
                result[rel] = read_file(s, root / rel, tmp)
            (out / "axes.json").write_text(json.dumps(result, indent=1), encoding="utf-8")
            print(rel, result[rel]["status"], len(result[rel].get("pages", {})), flush=True)
    finally:
        s.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
