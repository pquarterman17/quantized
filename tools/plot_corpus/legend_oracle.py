"""Read every corpus ``.opju``'s Legend and text objects FROM ORIGIN into one JSON oracle.

Wave 37 (``legend-oracle`` lane). #1383 reads the 2026b axis-title frame; the
``Legend`` and ``Text`` objects of that same frame stay unread (ledger F-213), so
this records what Origin itself says about them, per graph page and layer:

* the ``Legend`` object: ``exist(Legend, 16)``, ``legend.show``, the RAW
  ``legend.text$`` (``\\l(1) %(1)`` escapes as stored), ``legend.x`` / ``.y`` /
  ``.attach``;
* every OTHER graphic object of the layer that exists (``exist(name, 16)``): its
  name, ``.show``, RAW ``.text$``, ``.x``, ``.y``, ``.attach``. Axis-title and
  tick-label furniture (``XB`` ``YL`` ``YR`` ``XT``, ``RL*``, ``__*``) is counted,
  not listed: ``axis_title_oracle.py`` owns those.

LabTalk has no loop over a layer's graphic objects (``doc -e G`` / ``O`` / ``L`` ...
loop over points, plots or labels, probed 2026-12-02), so the names come from
Origin C: ``qz_objects`` in ``qz_tree.c`` iterates ``GraphLayer.GraphObjects`` and
LabTalk calls it as ``__o$ = qz_objects("<page>", <layer0>)$;``.

Output, written after EVERY file (``_meta.complete`` is false until the last)::

    <out>/legend_oracle/legends.json     keyed by corpus-relative path

Safety is ``axis_title_oracle``'s: ``Origin.Application`` only (via
``OriginSession``), a COPY of each project is loaded and deleted, nothing is saved
and no ``doc -s`` is sent (the next file starts with ``NewProject``), 120 s per
file, a timeout or failed Load starts a fresh session, huge projects go last.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/legend_oracle.py --out C:/Users/patri/origin_specimens_w35
"""

from __future__ import annotations

import argparse
import datetime
import json
import re
import shutil
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

FURNITURE = re.compile(r"^(XB|YL|YR|XT|RL[XY]\d(_\d_\d)?|__.*)$")
FIELDS = ("show", "x", "y", "attach")
METHOD = (
    "app.Load of a copy in an owned Origin.Application session; qz_tree.c compiled "
    "with run.LoadOC. Per graph page (doc -e P) and layer (page.active = i+1): object "
    'names from __o$ = qz_objects("<page>", <i>)$; (Origin C GraphLayer.GraphObjects), '
    "then per name exist(name,16), name.show, name.text$ (raw), name.x, name.y, "
    "name.attach; the Legend through the same fields on legend.*. XB/YL/YR/XT/RL*/__* "
    "are counted as furniture, not listed."
)


def read_object(s: Any, name: str) -> dict[str, Any]:
    rec: dict[str, Any] = {"name": name, "text": s.lts(f"{name}.text$")}
    for f in FIELDS:
        rec[f] = s.ltn(f"{name}.{f}")
    return rec


def read_legend(s: Any) -> dict[str, Any]:
    exists = bool(s.ltn("exist(Legend, 16)"))
    rec: dict[str, Any] = {"exists": exists}
    if exists:
        rec["text"] = s.lts("legend.text$")
        for f in FIELDS:
            rec[f] = s.ltn(f"legend.{f}")
    return rec


def read_layer(s: Any, page: str, index: int) -> dict[str, Any]:
    s.lt(f'string __o$ = ""; __o$ = qz_objects("{page}", {index})$;')
    raw = str(s.app.LTStr("__o$"))
    s.lt(f"win -a {page}; page.active = {index + 1};")
    names = [n for n in raw.split(";") if n]
    objects: list[dict[str, Any]] = []
    furniture = 0
    for n in names:
        if n == "Legend":
            continue
        if FURNITURE.match(n):
            furniture += 1
        elif s.ltn(f"exist({n}, 16)"):
            objects.append(read_object(s, n))
    return {
        "index": index,
        "object_names": names,
        "legend": read_legend(s),
        "objects": objects,
        "furniture_objects": furniture,
    }


def read_project(s: Any) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    skipped = 0
    for name in names:
        if name.startswith("sparkline"):  # worksheet-embedded sparklines, not figures
            skipped += 1
            continue
        s.lt(f"win -a {name};")
        n_layers = int(s.ltn("page.nlayers") or 0)
        pages.append(
            {
                "name": name,
                "long_name": s.lts("page.longname$"),
                "n_layers": n_layers,
                "layers": [read_layer(s, name, li) for li in range(n_layers)],
            }
        )
    if skipped:
        pages.append({"skipped_sparklines": skipped})
    return pages


def totals(data: dict[str, Any]) -> dict[str, int]:
    legends = texts = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok":
            continue
        for page in row["pages"]:
            for layer in page.get("layers", []):
                legends += bool(layer["legend"]["exists"])
                texts += len(layer["objects"])
    return {"legends": legends, "text_objects": texts}


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / "copy.opju"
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


def start_session(odir: Path) -> OriginSession:
    s = OriginSession(odir / "origin.pid").start()
    if not s.load_oc(HERE / "qz_tree.c", odir / "_oc"):
        s.close()
        raise RuntimeError("qz_tree.c failed to compile")
    return s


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
    ap.add_argument("--only", default="", help="substring filter on the relative path (smoke test)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]  # non-ASCII paths
    root = args.corpus or find_corpus()
    odir = args.out / "legend_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    partial = bool(args.only or args.limit)
    target = odir / ("legends_partial.json" if partial else "legends.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [p for p in corpus_files(root) if args.only in p.relative_to(root).as_posix()]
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
                    session = start_session(odir)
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
