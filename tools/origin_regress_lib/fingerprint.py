"""Value-free per-project fingerprint of an Origin import.

Everything recorded here is structure (names, bindings, counts, ranges the
reader decoded, colours, reasons) - never cell data. ``fingerprint_payload``
is pure so tests can build payloads synthetically; ``fingerprint_file`` is the
only function that touches the importer.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

# 9: the figure look carries tick_number (an axis whose numbers are Origin's Percent format, F-1151)
# 8: curves carry dropColor (the drop lines' own colour, F-1120)
# 7: the figure look carries tick_sides (opposite side, F-1110) and minor_ticks (F-1111)
# 6: curves carry dropLines / dropWidth; the figure look carries tick_labels_hidden and tick_marks
# 5: figures carry plot_title and the box_look; boxFill / boxEdge / boxAlpha on curves;
# 4: curves carry connect and yOffset; 3: the look keys; 2: figures carry idx/page and omitted
# entries keep every field
SCHEMA = 9
_AXIS_KEYS = ("x_from", "x_to", "x_log", "y_from", "y_to", "y_log")
# Curve fields kept verbatim; any field whose name suggests an error role
# (yErr / plus / minus / xErr / band) is kept too, so new roles are seen.
_CURVE_KEYS = (
    "book", "sheet", "x", "y", "xRecorded", "plotType", "style", "symbol",
    "color", "hidden", "lineStyle", "markerFill", "markerInterior", "markerAlpha", "markerEdge",
    "connect", "yOffset", "boxFill", "boxEdge", "boxAlpha", "dropLines", "dropWidth", "dropColor",
)  # fmt: skip
_ROLE_HINTS = ("err", "plus", "minus", "band")
_OMIT_LISTS = ("curve_sheet_omitted", "omitted_curves", "curve_omissions")


def _scalar(v: Any) -> Any:
    """JSON-stable, bounded form of one field (floats rounded; big -> hash)."""
    if isinstance(v, float):
        return round(v, 9)
    if v is None or isinstance(v, (bool, int, str)):
        return v
    text = repr(v)
    return "h:" + hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()[:12]


def curve_fp(c: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in c.items():
        if k in _CURVE_KEYS or any(h in k.lower() for h in _ROLE_HINTS):
            out[k] = _scalar(v)
    return out


def _look_fp(f: dict[str, Any]) -> dict[str, Any]:
    """The figure-level looks: title, tick numbers and marks, and the box page look, flattened."""
    out: dict[str, Any] = {}
    if f.get("plot_title"):
        out["plot_title"] = _scalar(f["plot_title"])
    if f.get("tick_labels_hidden"):  # F-883, F-1066: the axes Origin draws no numbers on
        out["tick_labels_hidden"] = ",".join(sorted(f["tick_labels_hidden"]))
    for axis, kind in sorted((f.get("tick_number_format") or {}).items()):  # F-1150
        out[f"tick_number.{axis}"] = kind
    for axis, mark in sorted((f.get("tick_marks") or {}).items()):  # F-1067
        out[f"tick_marks.{axis}"] = f"{mark.get('major')}/{mark.get('minor')}"
    for axis, side in sorted((f.get("tick_sides") or {}).items()):  # F-1110
        ticks = side.get("ticks")
        kind = "line_only" if ticks is None else "ticks" if ticks else "no_ticks"
        out[f"tick_sides.{axis}"] = kind
    for axis, count in sorted((f.get("minor_ticks") or {}).items()):  # F-1111
        out[f"minor_ticks.{axis}"] = count
    for k, v in sorted((f.get("box_look") or {}).items()):
        if isinstance(v, dict):
            out.update({f"box_look.{k}.{kk}": _scalar(vv) for kk, vv in sorted(v.items())})
        else:
            out[f"box_look.{k}"] = _scalar(v)
    return out


def figure_fp(f: dict[str, Any], idx: int = 0) -> dict[str, Any]:
    # Every field of an omitted entry is kept (not just book/X/Y), so entries
    # that lack a binding stay distinguishable instead of collapsing together.
    omitted = [
        {k: _scalar(v) for k, v in sorted(o.items())}
        for key in _OMIT_LISTS
        for o in f.get(key) or []
    ]
    return {
        "idx": idx,
        "name": f.get("name"),
        "page": _scalar(f.get("page")),
        "layer": f.get("layer"),
        "axes": {k: _scalar(f.get(k)) for k in _AXIS_KEYS},
        "curves": [curve_fp(c) for c in f.get("curves") or []],
        "omitted": omitted,
        "look": _look_fp(f),
        "fid": sorted((f.get("fidelity") or {}).get("omissions", [])),
    }


def book_fp(b: dict[str, Any]) -> dict[str, Any]:
    labels = repr(list(b.get("labels") or []))
    # A book sent in full (a lazy preview carries id/rows/cols; a loaded
    # entry carries time/values and the id in its metadata) fingerprints the
    # same as its preview, so loading a book is not a book_lost + book_gained.
    values = b.get("values") or []
    return {
        "id": b.get("id") or (b.get("metadata") or {}).get("origin_book"),
        "rows": b.get("rows") if "rows" in b else len(b.get("time") or []),
        "cols": b.get("cols") if "cols" in b else (len(values[0]) if values else 0),
        "labels": hashlib.sha1(labels.encode("utf-8", "replace")).hexdigest()[:12],
    }


def fingerprint_payload(p: dict[str, Any]) -> dict[str, Any]:
    m = p.get("origin_fidelity") or {}
    return {
        "status": m.get("status"),
        "omissions": sorted(m.get("omissions", [])),
        "total": m.get("graph_records_total"),
        "actionable": len(p.get("figures") or []),
        "filtered": sorted(
            f"{f.get('name', '')}|{f.get('reason', '')}" for f in m.get("filtered_figures", [])
        ),
        "unrecovered": m.get("unrecovered_graph_count", 0),
        "embedded": m.get("embedded_graph_count", 0),
        "books": [book_fp(b) for b in p.get("books") or []],
        "figures": [figure_fp(f, i) for i, f in enumerate(p.get("figures") or [])],
    }


def fingerprint_file(path: Path) -> dict[str, Any]:
    """Import one project and fingerprint it; failures are fingerprints too."""
    from quantized.io.origin_project import OriginProjectError
    from quantized.routes.parsers import _import_with_books

    try:
        payload, _ = _import_with_books(path)
    except OriginProjectError as e:
        return {"error": f"OriginProjectError: {str(e)[:160]}"}
    except Exception as e:  # noqa: BLE001 - a crash is a regression datum
        return {"error": f"crash {type(e).__name__}: {str(e)[:160]}"}
    if "origin_fidelity" not in payload:
        return {"error": "not_a_project"}
    return fingerprint_payload(payload)
