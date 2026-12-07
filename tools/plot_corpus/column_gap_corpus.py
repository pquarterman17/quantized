"""Origin's own bar spacing (Gap, Overlap, Width) of every corpus column / bar plot, from COM.

Wave 26 (``origin-decodes``). Reads the plots of the corpus projects that hold a column (203),
stacked column (213) or bar (215) plot through ``curve_style_oracle`` (a COPY of each project is
loaded in one owned ``Origin.Application``, nothing saved); ``qz_curve.c`` keeps the
``/Groups/All/Spacing/*`` leaves. ``--files`` is a JSON list of corpus-relative paths (the files
the earlier ``curve_style.json`` reports a bar plot in). Output ``<out>/column_gap_corpus.json``
has the ``curve_style_oracle`` row shape.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/column_gap_corpus.py --out ~/origin_specimens_w26 --files bar_files.json
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, find_corpus  # noqa: E402
from curve_style_oracle import new_session, one_file  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--files", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    rels = json.loads(args.files.read_text(encoding="utf-8"))
    odir = args.out / "column_gap_corpus"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    data: dict[str, Any] = {}
    target = args.out / "column_gap_corpus.json"
    session = None
    try:
        for i, rel in enumerate(rels, 1):
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(odir)
                with session.deadline(args.deadline):
                    row = one_file(session, root / rel, tmp)
            except Exception as exc:  # noqa: BLE001 - record, then start a fresh session
                timed_out = bool(session and session.timed_out)
                if session is not None:
                    session.close()
                session = None
                row = {"status": "timeout" if timed_out else "failed", "reason": repr(exc)[:300]}
            if row["status"] != "ok" and session is not None:
                session.close()
                session = None
            row["seconds"] = round(time.monotonic() - t0, 2)
            data[rel] = row
            target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            print(f"[{i}/{len(rels)}] {row['status']} {rel}", flush=True)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
