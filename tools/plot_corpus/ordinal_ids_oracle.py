"""Origin's own (x, y) points of chosen graph pages, to check ids read from their place (F-911).

``ledger F-911`` reads a column id that has no column record as its dataset's place among the
file's column dataset headers. This records, FROM ORIGIN, for each ``page`` named below the
dataset and the full (x, y) points every plot of every layer draws (``qz_curve.c`` counts them,
``qz_xyall.c``: ``DataPlot::GetDataPoints``), so ``ordinal_ids_compare.py`` can hold each
decoded column to them value by value. Values stay in the scratch ``--out`` directory: never
commit them.

Safety is ``empty_pages_oracle``'s: ``Origin.Application`` only (``OriginSession``, never
``ApplicationSI``), a COPY of each project, one project at a time, nothing saved, 120 s a file.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/ordinal_ids_oracle.py --out DIR "<rel>=Graph1,Graph2" ...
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
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def read_plot(s: Any, page: str, li: int, pi: int, tmp: Path) -> dict[str, Any]:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c; layer.plot = {pi + 1};")
    s.lt(f"range -w __rp = {pi + 1};")
    path = str((tmp / "xy.txt").resolve()).replace("\\", "/")
    n = int(s.ltn(f'qz_xy_file("{page}", {li}, {pi}, "{path}")') or 0)
    pts: list[list[float]] = []
    if n > 0:
        for line in (tmp / "xy.txt").read_text(encoding="utf-8").splitlines():
            x, _, y = line.partition("\t")
            if not line.strip():
                continue
            if not x or not y:
                raise RuntimeError(f"bad point line {line!r}")
            pts.append([float("nan" if v == "--" else v) for v in (x, y)])  # "--": missing
    return {"ref": s.lts('"%(__rp)"'), "dataset": s.lts('"%C"'), "n": n, "points": pts}


def read_page(s: Any, page: str, tmp: Path) -> list[list[dict[str, Any]]]:
    s.lt(f"win -a {page};")
    layers = []
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
        tree = str((tmp / "tree.txt").resolve()).replace("\\", "/")
        n = int(s.ltn(f'qz_cs_file("{page}", {li}, "{tree}")') or 0)  # qz_curve.c: plot count
        layers.append([read_plot(s, page, li, pi, tmp) for pi in range(max(n, 0))])
    return layers


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("targets", nargs="+", help='"<rel path under public/>=Page1,Page2"')
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = (args.corpus or find_corpus()) / "public"
    odir = args.out / "ordinal_ids_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    result: dict[str, Any] = {}
    s = OriginSession(odir / "origin.pid").start()
    try:
        if not s.load_oc(HERE / "qz_curve.c", odir / "_oc") or not s.load_oc(
            HERE / "qz_xyall.c", odir / "_oc"
        ):
            raise RuntimeError("qz_xyall.c failed to compile")
        for target in args.targets:
            rel, _, pages = target.partition("=")
            dst = tmp / ("copy" + Path(rel).suffix.lower())
            shutil.copyfile(root / rel, dst)
            try:
                with s.deadline(DEADLINE):
                    s.app.NewProject()
                    if not s.app.Load(str(dst.resolve())):
                        result[rel] = {"status": "failed"}
                    else:
                        result[rel] = {
                            "status": "ok",
                            "pages": {p: read_page(s, p, tmp) for p in pages.split(",") if p},
                        }
                    s.app.NewProject()
            finally:
                try:
                    dst.unlink(missing_ok=True)
                except OSError:  # Origin still holds the copy; the next target overwrites it
                    pass
            print(rel, result[rel]["status"], flush=True)
    finally:
        s.close()
        shutil.rmtree(tmp, ignore_errors=True)
    (odir / "points.json").write_text(json.dumps(result), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
