"""Read every corpus ``.opju`` layer's axis direction FROM ORIGIN into one JSON oracle.

Wave 42 (``reversed-axes`` lane). Origin can draw an axis right to left in two ways:
the stored ``from`` is larger than ``to``, or ``from < to`` together with a separate
"reverse" switch (LabTalk ``layer.x.reverse`` / ``layer.y.reverse``). The importer
only knew the first. This records, per graph page and layer, what Origin itself says:

* ``layer.x.reverse``, ``layer.y.reverse`` (the switch);
* ``layer.x.from`` / ``.to`` and ``layer.y.from`` / ``.to`` (the stored range);
* ``layer.x.type`` / ``layer.y.type`` (the axis scale: linear, log10, ...).

Output, written after EVERY file (``_meta.complete`` is false until the last)::

    <out>/axis_reverse_oracle/axis_reverse.json     keyed by corpus-relative path

Safety is ``legend_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a
COPY of each project is loaded and deleted, nothing is saved, 120 s per file, a
timeout or failed Load starts a fresh session, huge projects go last.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/axis_reverse_oracle.py --out C:/Users/patri/origin_specimens_w35
"""

from __future__ import annotations

import argparse
import datetime
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, SKIP_DIRS, corpus_files, find_corpus  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

AXES = ("x", "y")
FIELDS = ("reverse", "from", "to", "type")
METHOD = (
    "app.Load of a copy in an owned Origin.Application session. Per graph page "
    "(doc -e P) and layer (page.active = i+1): layer.{x,y}.reverse, .from, .to, .type."
)


def project_files(root: Path, ext: str) -> list[Path]:
    """The corpus projects of one extension (``opju`` or ``opj``), ``corpus_files``' order."""
    if ext == "opju":
        return corpus_files(root)
    keep = [
        p for p in root.rglob(f"*.{ext}") if not (SKIP_DIRS & set(p.relative_to(root).parts[:-1]))
    ]
    return sorted(
        keep, key=lambda p: (p.stat().st_size > 20_000_000, p.relative_to(root).as_posix())
    )


def read_axes(s: Any) -> dict[str, Any]:
    """The direction fields of the ACTIVE layer, as Origin reports them."""
    return {f"{ax}_{f}": s.ltn(f"layer.{ax}.{f}") for ax in AXES for f in FIELDS}


def read_project(s: Any) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    for name in names:
        if name.startswith("sparkline"):  # worksheet-embedded sparklines, not figures
            continue
        s.lt(f"win -a {name};")
        n_layers = int(s.ltn("page.nlayers") or 0)
        layers = []
        for li in range(n_layers):
            s.lt(f"win -a {name}; page.active = {li + 1};")
            layers.append({"index": li, **read_axes(s)})
        pages.append(
            {
                "name": name,
                "long_name": s.lts("page.longname$"),
                "n_layers": n_layers,
                "layers": layers,
            }
        )
    return pages


def totals(data: dict[str, Any]) -> dict[str, int]:
    layers = rev_x = rev_y = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            for layer in page.get("layers", []):
                layers += 1
                rev_x += bool(layer.get("x_reverse"))
                rev_y += bool(layer.get("y_reverse"))
    return {"layers": layers, "x_reverse": rev_x, "y_reverse": rev_y}


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / f"copy{src.suffix}"
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        pages = read_project(s)
        return {"status": "ok", "pages": pages, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:  # Origin may still hold the copy open; the end-of-run rmtree gets it
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def meta(s: Any | None, complete: bool, prior: dict[str, Any]) -> dict[str, Any]:
    out = dict(prior)
    out.update({"method": METHOD, "date": datetime.date.today().isoformat(), "complete": complete})
    if s is not None:
        out["origin_version"] = s.ltn("@V")
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--ext", choices=("opju", "opj"), default="opju", help="project kind to walk")
    ap.add_argument("--only", default="", help="substring filter on the relative path (smoke test)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]  # non-ASCII paths
    root = args.corpus or find_corpus()
    odir = args.out / "axis_reverse_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    stem = "axis_reverse" if args.ext == "opju" else "axis_reverse_opj"
    target = odir / (f"{stem}_partial.json" if partial else f"{stem}.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [
        p for p in project_files(root, args.ext) if args.only in p.relative_to(root).as_posix()
    ]
    if args.limit:
        files = files[: args.limit]

    def write(complete: bool, s: Any | None) -> None:
        data["_meta"] = meta(s, complete, data.get("_meta", {}))
        data["_meta"]["totals"] = totals(data)
        target.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")

    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            if args.resume and data.get(rel, {}).get("status") == "ok":
                continue
            t0 = time.monotonic()
            try:
                if session is None:
                    session = OriginSession(odir / "origin.pid").start()
                    print(f"origin pid {session.owned.pid if session.owned else '?'}", flush=True)
                with session.deadline(args.deadline):
                    row = one_file(session, src, tmp)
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
            write(False, session)
            n_p = len(row.get("pages", []))
            print(f"[{i}/{len(files)}] {row['status']} {n_p} pages {rel}", flush=True)
        write(not partial, session)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
