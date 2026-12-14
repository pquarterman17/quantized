"""Export named graph pages of an Origin project as Origin itself draws them (PNG).

The visual half of the empty-pages oracle (``empty_pages_oracle.py`` reads plots, this one reads
pictures): a COPY of the project is loaded in an owned ``Origin.Application`` session
(``OriginSession``, never ``ApplicationSI``), each named page is exported with ``expGraph`` to
``--out``, nothing is saved. ``--out`` must be outside the repo and the private corpus.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/page_export_oracle.py --project P.opj --pages Graph1,Graph4 --out DIR
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--project", type=Path, required=True)
    ap.add_argument("--pages", required=True, help="comma-separated page short names")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--width", type=int, default=800)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    copy = args.out / ("copy" + args.project.suffix.lower())
    shutil.copyfile(args.project, copy)
    out_dir = str(args.out.resolve()).replace("\\", "/")
    rows: dict[str, dict[str, object]] = {}
    with OriginSession(args.out / "origin.pid") as s:
        with s.deadline(180):
            if not s.app.Load(str(copy.resolve())):
                raise SystemExit("Load returned false")
            for page in [p for p in args.pages.split(",") if p]:
                s.lt(f"win -a {page}; page.active = 1;")
                s.lt(
                    f'expGraph type:=png path:="{out_dir}" filename:="{page}" '
                    f"overwrite:=replace tr1.unit:=2 tr1.width:={args.width};"
                )
                rows[page] = {
                    "png": (args.out / f"{page}.png").exists(),
                    "layers": int(s.ltn("page.nlayers") or 0),
                }
                print(page, rows[page], flush=True)
    copy.unlink(missing_ok=True)
    (args.out / "pages.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
