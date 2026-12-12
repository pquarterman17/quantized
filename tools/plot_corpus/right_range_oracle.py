"""The right-hand Y range of every layer of the corpus, read FROM ORIGIN (ledger F-970).

``Origin.Application`` only (``OriginSession``: one instance, killed by its exact PID; a COPY of
each corpus file is loaded, nothing is saved). For each graph page listed in ``--pages`` (a JSON
``{relative path: {page: ...}}``, the pages whose file holds ``_cart_object`` attachments) and each
layer: ``layer.y.from`` / ``to`` / ``layer.y2.from`` / ``to``, and, where the right range may be its
own (``y2`` differs from ``y``, or ``--all-trees``), the layer's ``Axes/Y/IndividualRescale`` and
``Scale2/From`` / ``To`` nodes. Output ``<out>/right_range/census.json``.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/right_range_oracle.py census --pages fileside.json --out <specimen dir>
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
from stat_right_y_oracle import axes_leaves, fwd, new_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

LT = ("layer.y.from", "layer.y.to", "layer.y2.from", "layer.y2.to")


def census_page(s: Any, name: str, tmp: Path, trees: bool) -> list[dict[str, Any]]:
    s.lt(f"win -a {name};")
    layers = []
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {name}; page.active = {li + 1};")
        row: dict[str, Any] = {"index": li, "lt": {q: s.ltn(q) for q in LT}}
        lt = row["lt"]
        if trees or lt[LT[0]] != lt[LT[2]] or lt[LT[1]] != lt[LT[3]]:
            lf = tmp / "layer.txt"
            s.ltn(f'qz_bx_layer("{name}", {li}, "{fwd(lf)}", 1, 0)')
            row["axes"] = axes_leaves(lf)
        layers.append(row)
    return layers


def census_file(s: Any, src: Path, pages: list[str], tmp: Path, trees: bool) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        # (a LabTalk string holds 255 characters: a page list built in one is cut short)
        wanted = [n for n in pages if s.ltn(f"exist({n})")]
        return {
            "status": "ok",
            # exist(name, 3) is 3 for a graph window; a workbook that hosts embedded graphs holds
            # `_cart_object` attachments too, and its "layers" are sheets
            "graph": {n: s.ltn(f"exist({n}, 3)") == 3 for n in wanted},
            "pages": {n: census_page(s, n, tmp, trees) for n in wanted},
        }
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def run_census(args: argparse.Namespace) -> int:
    out = args.out / "right_range"
    tmp = out / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    root = args.corpus or find_corpus()
    wanted = json.loads(args.pages.read_text(encoding="utf-8"))
    data: dict[str, Any] = {}
    session = None
    try:
        for i, (rel, pages) in enumerate(sorted(wanted.items()), 1):
            if args.only and not any(o in rel for o in args.only):
                continue
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(out)
                with session.deadline(args.deadline):
                    row = census_file(session, root / rel, list(pages), tmp, args.all_trees)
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
            (out / "census.json").write_text(json.dumps(data), encoding="utf-8")
            found = len(row.get("pages", {}))
            print(f"[{i}/{len(wanted)}] {row['status']} {found} pages", flush=True)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    ce = sub.add_parser("census")
    ce.add_argument("--out", type=Path, required=True)
    ce.add_argument("--pages", type=Path, required=True)
    ce.add_argument("--corpus", type=Path, default=None)
    ce.add_argument("--only", action="append", default=[])
    ce.add_argument("--all-trees", action="store_true")
    ce.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    return run_census(args)


if __name__ == "__main__":
    raise SystemExit(main())
