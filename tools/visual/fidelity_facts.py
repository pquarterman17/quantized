"""Export-side facts for ``fidelity_audit.mjs``: replay captured export requests
through the real route and read what matplotlib drew.

``python tools/visual/fidelity_facts.py OUTDIR`` reads ``OUTDIR/<case>.request.json``
and writes ``<case>.export.json`` and ``<case>.export.png`` beside it.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

os.environ.setdefault("QZ_API_TOKEN", "fidelity-audit-token-0123456789abcdef")

from fastapi.testclient import TestClient
from matplotlib.collections import LineCollection, PathCollection
from matplotlib.colors import to_hex
from matplotlib.figure import Figure

from quantized.app import create_app
from quantized.auth import TOKEN_HEADER
from quantized.security import ALLOWED_HOSTS

_captured: list[dict[str, Any]] = []
_savefig = Figure.savefig


def _ticks(axis: Any, lim: tuple[float, float]) -> list[list[Any]]:
    lo, hi = sorted(lim)
    pad = (hi - lo) * 1e-9
    out = []
    for loc, text in zip(axis.get_majorticklocs(), axis.get_majorticklabels(), strict=False):
        if lo - pad <= loc <= hi + pad:
            out.append([float(loc), text.get_text()])
    return out


def _clipped(ax: Any) -> int:
    """Markers of points in view that the axes box cuts (more than half a point)."""
    box, n = ax.bbox, 0
    px = ax.figure.dpi / 72.0
    for ln in ax.get_lines():
        if str(ln.get_marker()) in ("None", "", " ", "_", "|") or not ln.get_clip_on():
            continue
        r = ln.get_markersize() / 2.0 * px
        xy = ax.transData.transform(ln.get_xydata())
        for x, y in xy:
            if box.x0 <= x <= box.x1 and box.y0 <= y <= box.y1:
                n += min(x - box.x0, box.x1 - x, y - box.y0, box.y1 - y) < r - 0.5 * px
    return int(n)


def _axes(ax: Any) -> dict[str, Any]:
    lines = []
    for ln in ax.get_lines():
        x, y = ln.get_xdata(), ln.get_ydata()
        lines.append(
            {
                "label": str(ln.get_label()),
                "color": to_hex(ln.get_color()),
                "lw": ln.get_linewidth(),
                "ls": ln.get_linestyle(),
                "dash": getattr(ln, "_unscaled_dash_pattern", None),
                "marker": str(ln.get_marker()),
                "ms": ln.get_markersize(),
                "drawstyle": ln.get_drawstyle(),
                "alpha": ln.get_alpha(),
                "z": ln.get_zorder(),
                "n": len(x),
                "visible": ln.get_visible(),
                "x": [str(v) for v in list(x)[:4]],
                "y": [str(v) for v in list(y)[:4]],
            }
        )
    colls = []
    for c in ax.collections:
        entry: dict[str, Any] = {"type": type(c).__name__, "label": str(c.get_label())}
        if isinstance(c, PathCollection):
            entry["n"] = len(c.get_offsets())
        if isinstance(c, LineCollection):
            entry["n"] = len(c.get_segments())
            entry["seg"] = [s.tolist() for s in c.get_segments()[:3]]
        colls.append(entry)
    legend = ax.get_legend()
    return {
        "bbox": [float(v) for v in ax.get_position().bounds],
        "xlim": [float(v) for v in ax.get_xlim()],
        "ylim": [float(v) for v in ax.get_ylim()],
        "xscale": ax.get_xscale(),
        "yscale": ax.get_yscale(),
        "xlabel": ax.get_xlabel(),
        "ylabel": ax.get_ylabel(),
        "title": ax.get_title(),
        "xticks": _ticks(ax.xaxis, ax.get_xlim()),
        "yticks": _ticks(ax.yaxis, ax.get_ylim()),
        "xoffset": ax.xaxis.get_offset_text().get_text(),
        "yoffset": ax.yaxis.get_offset_text().get_text(),
        "lines": lines,
        "collections": colls,
        "patches": len(ax.patches),
        "clipped": _clipped(ax),
        "texts": [[t.get_text(), [float(v) for v in t.get_position()]] for t in ax.texts],
        "legend": [t.get_text() for t in legend.get_texts()] if legend else None,
    }


def _spy(fig: Figure, *args: Any, **kwargs: Any) -> Any:
    out = _savefig(fig, *args, **kwargs)
    legends = [[t.get_text() for t in lg.get_texts()] for lg in fig.legends]
    _captured.append(
        {
            "size_in": [float(v) for v in fig.get_size_inches()],
            "axes": [_axes(a) for a in fig.axes],
            "figlegends": legends,
            "figtexts": [t.get_text() for t in fig.texts],
        }
    )
    return out


def main(outdir: Path) -> int:
    Figure.savefig = _spy  # type: ignore[method-assign]
    ALLOWED_HOSTS.add("testserver")
    app = create_app()
    client = TestClient(app, headers={TOKEN_HEADER: app.state.api_token})
    failed = 0
    for req in sorted(outdir.glob("*.request.json")):
        name = req.name.removesuffix(".request.json")
        body = json.loads(req.read_text(encoding="utf-8"))
        url = body.pop("__path", "/api/export/figure")
        _captured.clear()
        res = client.post(url, json={**body, "fmt": "png", "dpi": 110})
        if res.status_code != 200 or not _captured:
            failed += 1
            facts: dict[str, Any] = {"error": res.status_code, "detail": res.text[:600]}
        else:
            facts = {**_captured[-1], "warnings": res.headers.get("x-figure-warnings")}
            (outdir / f"{name}.export.png").write_bytes(res.content)
        (outdir / f"{name}.export.json").write_text(json.dumps(facts, indent=1), encoding="utf-8")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
