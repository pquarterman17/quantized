# ruff: noqa: E501
"""Replay export requests captured from real Origin graphs through ``text_overlap``.

    uv run --no-sync python tools/text_overlap_corpus.py DIR [--png OUT] [--json out.json]

``DIR`` holds ``<tag>__<graph>.json`` files ``{"route": "figure-page", "body": {...}}``: the
request the app posts when a graph of an imported project is exported (captured with a headless
browser, intercepting ``/api/export/*``). The same table as the gallery is printed.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import text_overlap as to  # noqa: E402
from text_overlap_gallery import client, table  # noqa: E402


def replay(c: Any, path: Path, png: Path | None) -> dict[str, Any]:
    job = json.loads(path.read_text(encoding="utf8"))
    body = job["body"]
    body["fmt"] = "png"
    body["dpi"] = 100
    with to.capture() as caps:
        r = c.post(f"/api/export/{job['route']}", json=body)
    row: dict[str, Any] = {
        "figure": path.stem,
        "size": "page",
        "route": job["route"],
        "status": r.status_code,
    }
    if r.status_code != 200:
        row["error"] = r.text[:160]
        return row
    if png is not None:
        png.mkdir(parents=True, exist_ok=True)
        (png / f"{path.stem}.png").write_bytes(r.content)
    hits = []
    for fig, tight in caps:
        rep = to.analyse(fig, tight=tight)
        hits += [{"cause": x.cause, "pt": round(x.pt, 1), "a": x.a, "b": x.b} for x in rep.hits]
    row["hits"] = hits
    return row


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dir", type=Path)
    ap.add_argument("--png", type=Path)
    ap.add_argument("--json", type=Path)
    ap.add_argument("--no-fix", action="store_true", help="the table before the fixes")
    a = ap.parse_args()
    if a.no_fix:
        to.disable_fixes()
    c = client()
    rows = [replay(c, p, a.png) for p in sorted(a.dir.glob("*.json"))]
    if a.json:
        a.json.write_text(json.dumps(rows, indent=1))
    print(table(rows))


if __name__ == "__main__":
    main()
