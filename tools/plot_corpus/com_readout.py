"""One read-only COM read-out of real projects: what Origin says each plot and book holds.

For every project given: each graph layer's ``%Z``, each plot's type, data range,
dataset and X dataset (``origin_oracle.read_layer``), and each workbook's sheets
with their columns (name, long name, designation). It answers the questions a
binding decode is blocked on in one pass, instead of one script per question.

The project is COPIED into ``--out`` and the copy is loaded; nothing is saved.
Only ``Origin.Application`` is dispatched (``origin_session``), and it refuses to
start beside another Origin. The output holds file and book names, so keep it out
of the repository when the projects are private.

    uv run --with pywin32 python tools/plot_corpus/com_readout.py --out DIR FILE...
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path
from typing import Any

from origin_oracle import read_layer
from origin_session import OriginSession

HERE = Path(__file__).resolve().parent


def _pages(session: Any, kind: str) -> list[str]:
    """Short names of every page in the COM collection ``kind`` (``WorksheetPages`` /
    ``GraphPages``); LabTalk's ``doc -e`` loop returns its own body over COM."""
    return [str(page.Name) for page in getattr(session.app, kind)]


def _int(value: float | None) -> int:
    return 0 if value is None else int(value)


def read_book(session: Any, book: str) -> dict[str, Any]:
    session.lt(f"win -a {book};")
    sheets = []
    for k in range(1, _int(session.ltn("page.nlayers")) + 1):
        session.lt(f"win -a {book}; page.active = {k};")
        cols = [
            {
                "name": session.lts(f"wks.col{j}.name$"),
                "lname": session.lts(f"wks.col{j}.lname$"),
                "type": _int(session.ltn(f"wks.col{j}.type")),
                "nrows": _int(session.ltn(f"wks.col{j}.nrows")),
            }
            for j in range(1, _int(session.ltn("wks.ncols")) + 1)
        ]
        sheets.append({"name": session.lts("wks.name$"), "cols": cols})
    return {"long_name": session.lts('"%(page.longname$)"'), "sheets": sheets}


def read_page(session: Any, page: str) -> dict[str, Any]:
    session.lt(f"win -a {page};")
    layers = []
    for li in range(_int(session.ltn(f'qz_nlayers("{page}")'))):
        session.lt(f"win -a {page};")
        layers.append(read_layer(session, page, li))
    return {"long_name": session.lts('"%(page.longname$)"'), "layers": layers}


def read_project(session: Any, project: Path, out: Path, max_pages: int) -> dict[str, Any]:
    copy = out / "copy" / project.name
    copy.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(project, copy)
    session.app.NewProject()
    if not session.app.Load(str(copy.resolve()).replace("/", "\\")):
        return {"error": "Origin did not load the project"}
    result: dict[str, Any] = {"books": {}, "graphs": {}}
    for book in _pages(session, "WorksheetPages"):
        result["books"][book] = read_book(session, book)
    pages = _pages(session, "GraphPages")
    result["graph_count"] = len(pages)
    for page in pages[:max_pages]:
        result["graphs"][page] = read_page(session, page)
    return result


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--max-pages", type=int, default=250)
    ap.add_argument("--seconds", type=float, default=300, help="deadline per project")
    ap.add_argument("files", nargs="+", type=Path)
    args = ap.parse_args()
    sys.stdout.reconfigure(errors="replace")  # a console code page cannot print every file name
    args.out.mkdir(parents=True, exist_ok=True)
    for project in args.files:
        digest = hashlib.sha1(project.read_bytes()).hexdigest()[:8]
        target = args.out / f"{project.stem[:40]}-{digest}.json"
        if target.exists():
            continue
        # one instance per project: a hung load kills only its own read-out
        try:
            with OriginSession(args.out / "origin.pid") as session:
                with session.deadline(args.seconds):
                    if not session.load_oc(HERE / "qz_oracle.c", args.out / "oc"):
                        raise RuntimeError("qz_oracle.c did not compile")
                    data = read_project(session, project, args.out, args.max_pages)
        except Exception as exc:  # noqa: BLE001 - one bad project must not end the sweep
            data = {"error": f"{type(exc).__name__}: {exc}"[:300]}
        data["source"] = str(project)
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        print(
            target.name,
            data.get("error") or f"{len(data['books'])} books, {len(data['graphs'])} graphs",
            flush=True,
        )


if __name__ == "__main__":
    main()
