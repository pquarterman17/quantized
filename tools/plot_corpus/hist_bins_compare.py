"""Compare each histogram layer's SAVED bin triple with Origin's LIVE one (no COM).

Reads ``hist_bins.json`` (``hist_bins_oracle.py``) and each corpus ``.opju``'s bytes. A page's plot
records (``opju_marginal_bins.strip_bin_records``, the tag ``7a 11 11 11 03 00 01 00 28 00 00 00``
followed by begin, end, width) are consumed in LAYER order, one record per 219 plot, as
``opju_layer_hist_bins.page_hist_plan`` does; a layer's records must share one triple. A page whose
record count differs from its 219 plot count cannot be attributed and is reported as such, never
guessed. A layer agrees when saved and live (BinBegin, BinEnd, BinSize) match to 1e-9 relative.

    uv run --no-project --with numpy python tools/plot_corpus/hist_bins_compare.py \
        --oracle C:/Users/patri/origin_specimens_w35/hist_bins_oracle/hist_bins.json
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / "src"))

from quantized.io.origin_project.opju_marginal_bins import strip_bin_records  # noqa: E402
from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402

Triple = tuple[float, float, float]


def live_triple(layer: dict[str, Any]) -> Triple | None:
    h = layer.get("histogram") or {}
    vals = (h.get("BinBegin"), h.get("BinEnd"), h.get("BinSize"))
    if any(v is None for v in vals):
        return None
    return (float(vals[0]), float(vals[1]), float(vals[2]))  # type: ignore[arg-type]


def same(a: Triple, b: Triple) -> bool:
    return all(math.isclose(x, y, rel_tol=1e-9, abs_tol=1e-9) for x, y in zip(a, b, strict=True))


def attribute(records: list[Triple], layers: list[dict[str, Any]]) -> dict[str, Triple | str]:
    """``{layer index: saved triple}`` or ``{layer index: reason}`` (module docstring)."""
    need = sum(int(ly["n_hist_plots"]) for ly in layers)
    if len(records) != need:
        reason = f"unattributed: {len(records)} records for {need} histogram plots"
        return {str(ly["index"]): reason for ly in layers}
    out: dict[str, Triple | str] = {}
    at = 0
    for ly in sorted(layers, key=lambda ly: int(ly["index"])):
        n = int(ly["n_hist_plots"])
        group = records[at : at + n]
        at += n
        out[str(ly["index"])] = (
            group[0] if all(same(g, group[0]) for g in group) else "records of one layer differ"
        )
    return out


def compare(oracle: dict[str, Any], corpus: Path) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for rel, rec in oracle.items():
        if rel == "_meta" or rec.get("status") != "ok" or not rec.get("pages"):
            continue
        b = (corpus / rel).read_bytes()
        for page, pg in rec["pages"].items():
            layers = sorted(pg["layers"].values(), key=lambda ly: int(ly["index"]))
            span = page_span(b, page)
            saved = (
                attribute(strip_bin_records(b, span), layers)
                if span
                else {str(ly["index"]): "page not found in bytes" for ly in layers}
            )
            for ly in layers:
                s, live = saved[str(ly["index"])], live_triple(ly)
                if isinstance(s, str):
                    verdict = s
                elif live is None:
                    verdict = "no live triple"
                else:
                    verdict = "agree" if same(s, live) else "DISAGREE"
                rows.append(
                    {
                        "file": rel,
                        "page": page,
                        "layer": ly["index"],
                        "plots": ly["n_hist_plots"],
                        "saved": None if isinstance(s, str) else list(s),
                        "live": None if live is None else list(live),
                        "auto_bin": (ly.get("histogram") or {}).get("AutoBin"),
                        "data_height": (ly.get("histogram") or {}).get("DataHeight"),
                        "x": [ly.get("x_from"), ly.get("x_to")],
                        "verdict": verdict,
                    }
                )
    return {"rows": rows, "verdicts": Counter(r["verdict"].split(":")[0] for r in rows)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    from axis_title_oracle import find_corpus

    res = compare(json.loads(args.oracle.read_text(encoding="utf-8")), args.corpus or find_corpus())
    rows = res["rows"]
    print("layers", len(rows), dict(res["verdicts"]))
    print("DataHeight", dict(Counter(r["data_height"] for r in rows)))
    print("AutoBin", dict(Counter(r["auto_bin"] for r in rows)))
    for r in rows:
        if r["verdict"] != "agree":
            print(r["verdict"], r["file"], r["page"], r["layer"], r["saved"], r["live"], r["x"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
