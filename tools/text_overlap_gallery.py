# ruff: noqa: E501
"""Gallery for ``text_overlap``: native figures through the real export routes, 3 sizes each.

    uv run --no-sync python tools/text_overlap_gallery.py [--png DIR] [--json out.json] [--only NAME]

Prints one row per (figure, size): kind, number of overlaps, worst pt, and the CAUSE counts at the
end. ``--png DIR`` also writes each figure's PNG (for looking at the pictures).
"""

from __future__ import annotations

import argparse
import contextlib
import json
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import text_overlap as to  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from text_overlap_cases import CASES, LONG, LONGNAMES, ds, page, stat, xy  # noqa: E402,F401

from quantized.app import create_app  # noqa: E402
from quantized.auth import TOKEN_HEADER  # noqa: E402
from quantized.security import ALLOWED_HOSTS  # noqa: E402

SIZES = {"small": (3.0, 2.2), "mid": (5.0, 3.6), "large": (8.0, 5.5)}


def client() -> TestClient:
    ALLOWED_HOSTS.add("testserver")
    app = create_app()
    c = TestClient(app)
    c.headers[TOKEN_HEADER] = app.state.api_token
    return c


@contextlib.contextmanager
def sized(route: str, w: float, h: float) -> Iterator[None]:
    """The statistics routes take no width / height (the style preset sets the page): for them the
    size of the case is put into the preset for the duration of the request."""
    if route not in ("statplot-figure", "categorical-figure"):
        yield
        return
    from quantized.calc.figure_styles import FigureStyle

    old = (FigureStyle.fig_width_in, FigureStyle.fig_height_in)
    FigureStyle.fig_width_in = property(lambda self: w)  # type: ignore[method-assign,assignment]
    FigureStyle.fig_height_in = property(lambda self: h)  # type: ignore[method-assign,assignment]
    try:
        yield
    finally:
        FigureStyle.fig_width_in, FigureStyle.fig_height_in = old  # type: ignore[method-assign,assignment]


def run_case(c: TestClient, name: str, size: str, png: Path | None) -> dict[str, Any]:
    route, build = CASES[name]
    w, h = SIZES[size]
    body = build(w, h)
    body.setdefault("fmt", "png")
    body["fmt"] = "png"
    body.setdefault("dpi", 100)
    with to.capture() as caps, sized(route, w, h):
        r = c.post(f"/api/export/{route}", json=body)
    row: dict[str, Any] = {"figure": name, "size": size, "route": route, "status": r.status_code}
    if r.status_code != 200:
        row["error"] = r.text[:160]
        return row
    if png is not None:
        png.mkdir(parents=True, exist_ok=True)
        (png / f"{name}__{size}.png").write_bytes(r.content)
    hits = []
    for fig, tight in caps:
        rep = to.analyse(fig, tight=tight)
        hits += [{"cause": x.cause, "pt": round(x.pt, 1), "a": x.a, "b": x.b} for x in rep.hits]
    row["hits"] = hits
    return row


def table(rows: list[dict[str, Any]]) -> str:
    out = [f"{'figure':18} {'size':6} {'n':>3} {'worst pt':>8}  status"]
    causes: dict[str, int] = {}
    for r in rows:
        hits = r.get("hits", [])
        worst = max((h["pt"] for h in hits), default=0)
        out.append(
            f"{r['figure']:18} {r['size']:6} {len(hits):3d} {worst:8.1f}  {r['status']} {r.get('error', '')}"
        )
        for h in hits:
            causes[h["cause"]] = causes.get(h["cause"], 0) + 1
    out.append("")
    out.append(f"{'cause':40} count")
    for k, v in sorted(causes.items(), key=lambda kv: -kv[1]):
        out.append(f"{k:40} {v}")
    out.append(f"{'TOTAL':40} {sum(causes.values())}")
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--png", type=Path)
    ap.add_argument("--json", type=Path)
    ap.add_argument("--only")
    ap.add_argument("--no-fix", action="store_true", help="the table before the fixes")
    a = ap.parse_args()
    if a.no_fix:
        to.disable_fixes()
    c = client()
    rows = []
    for name in CASES:
        if a.only and a.only not in name:
            continue
        for size in SIZES:
            rows.append(run_case(c, name, size, a.png))
    if a.json:
        a.json.write_text(json.dumps(rows, indent=1))
    print(table(rows))


if __name__ == "__main__":
    main()
