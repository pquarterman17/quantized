"""Judge every layer's axis titles of the corpus against Origin's own read-back (F-500).

Inputs (local, read-only, never committed): the title oracle
(``axis_title_oracle/axis_titles.json``: raw text and ``show`` of the XB / YL / YR objects per
layer, from ``axis_title_oracle.py``) and the curve oracle (``curve_style_oracle/curve_style.json``:
each plot's data reference, whose last quoted part is the column's Long Name). Every project goes
through the real import (``score_import.import_specimen``).

For each SHOWN title object, the verdict is:

* ``equal`` / ``different`` / ``none`` (we say nothing) for a literal title: our text against
  the raw text with its markup removed;
* for an automatic title (one code ``%(?X)`` / ``%(?Y)``): our text against the Long Name of the
  first plot of the layer in Origin's own plot list (the column letter when it has none), with
  the unit appended when we carry one. The X name is judged by the first plot's X column
  letter (the oracle holds no X Long Name), and the unit and the options other than the bare
  form are not read back by Origin's API: those count as ``unjudged``.
* ``label_not_read``: we resolved to the bare column letter where Origin has a Long Name
  (the label readers did not read it; not this module's input to fix);
* the plot compared is Origin's plot of OUR first curve's column: Origin's plot list includes
  plots it hides, so its first entry is not the first drawn one (BET `Graph1`: the picture names
  the axis after the first visible plot).

    uv run python tools/plot_corpus/axis_title_judge.py [--before] [--out FILE] [substring ...]

``--before`` switches the lone-code reading off (the state before F-500).
"""

from __future__ import annotations

import argparse
import collections
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from score_import import import_specimen  # noqa: E402

from quantized.io.origin_project import opju_auto_titles, opju_axis_frames  # noqa: E402
from quantized.io.origin_project.origin_richtext import clean_richtext  # noqa: E402

ORACLE = Path.home() / "origin_specimens_w35"
FIELDS = (("x", "xb"), ("y", "yl"), ("y2", "yr"))


def _ref_parts(ref: str) -> tuple[str, str]:
    """``(column letter, Long Name)`` of an oracle plot reference ``[Book]"Sheet"!G"Long"``."""
    tail = ref.rsplit("!", 1)[-1]
    letter, _, rest = tail.partition('"')
    return letter, rest.rstrip('"')


def _norm(text: str) -> str:
    """Line breaks and runs of blanks joined to one space (F-355 joins a title's lines)."""
    return " ".join(text.split())


def _plot_of(plots: list[dict[str, Any]], letter: str) -> dict[str, Any] | None:
    """The oracle plot of column ``letter`` (its ``dataset`` ends in ``_<letter>``)."""
    return next((q for q in plots if _ref_parts(str(q.get("ref", "")))[0] == letter), None)


def judge_layer(
    fig: dict[str, Any], layer: dict[str, Any], plots: list[dict[str, Any]]
) -> list[tuple[str, str, str, str]]:
    """``(axis, class, verdict, detail)`` rows of one layer."""
    rows: list[tuple[str, str, str, str]] = []
    first = (fig.get("curves") or [None])[0]
    for axis, key in FIELDS:
        obj = layer.get(key) or {}
        if not obj.get("exists") or not obj.get("show"):
            continue
        cleaned = clean_richtext(str(obj.get("text", ""))).strip()
        ours = _norm(str(fig.get(f"{axis}_title") or ""))
        code = opju_auto_titles.auto_code(cleaned)
        if code is None:
            if "%(" in cleaned or not cleaned:
                rows.append((axis, "other", "unjudged", cleaned))
                continue
            want = _norm(cleaned)
            verdict = "equal" if ours == want else ("none" if not ours else "different")
            rows.append((axis, "literal", verdict, f"{ours!r} / {want!r}"))
            continue
        if not ours:
            rows.append((axis, "auto", "none", cleaned))
            continue
        plot = _plot_of(plots, str(first.get("y"))) if first and axis != "x" else None
        if code[1] != "" or axis == "x" or plot is None:
            rows.append((axis, "auto", "unjudged", f"{ours!r}"))
            continue
        letter, long = _ref_parts(str(plot.get("ref", "")))
        name = _norm(clean_richtext(long)) or letter
        ok = ours == name or ours.startswith(name + " (")
        if ok:
            rows.append((axis, "auto", "equal", f"{ours!r} / {name!r}"))
        elif (
            ours == letter
        ):  # a bare letter where Origin has a Long Name: the label reader missed it
            rows.append((axis, "auto", "label_not_read", f"{ours!r} / {name!r}"))
        else:
            rows.append((axis, "auto", "different", f"{ours!r} / {name!r}"))
    return rows


def _corpus_root() -> Path:
    """``test-data/origin`` of the nearest ancestor that holds one (a worktree walks up)."""
    for up in HERE.parents:
        if (up / "test-data" / "origin").is_dir():
            return up / "test-data" / "origin"
    return Path("test-data") / "origin"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--before", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--root", default=str(_corpus_root()))
    ap.add_argument("only", nargs="*")
    a = ap.parse_args()
    if a.before:
        opju_axis_frames.auto_code = lambda t: None  # type: ignore[assignment]
    titles = json.loads(
        (ORACLE / "axis_title_oracle" / "axis_titles.json").read_text(encoding="utf-8")
    )
    curves = json.loads(
        (ORACLE / "curve_style_oracle" / "curve_style.json").read_text(encoding="utf-8")
    )
    count: collections.Counter[tuple[str, str]] = collections.Counter()
    bad: list[dict[str, Any]] = []
    for rel, ent in titles.items():
        if (
            rel == "_meta"
            or ent.get("status") != "ok"
            or (a.only and not any(o in rel for o in a.only))
        ):
            continue
        path = Path(a.root) / rel
        if not path.is_file():
            continue
        try:
            _books, figs, _ = import_specimen(path)
        except Exception as exc:  # a project that does not import judges nothing
            count[("file", "import_error")] += 1
            print("ERR", rel, repr(exc)[:80], file=sys.stderr)
            continue
        pages = {p["name"]: p for p in ent["pages"] if "layers" in p}
        cpages = {p["name"]: p for p in (curves.get(rel) or {}).get("pages", []) if "layers" in p}
        for fig in figs:
            pg = pages.get(fig.get("name"))
            idx = int(fig.get("layer") or 0) - 1
            if pg is None or not 0 <= idx < len(pg["layers"]):
                count[("layer", "no_oracle_layer")] += 1
                continue
            cl = (cpages.get(fig.get("name")) or {}).get("layers") or []
            plots = cl[idx].get("plots", []) if idx < len(cl) else []
            for axis, cls, verdict, detail in judge_layer(fig, pg["layers"][idx], plots):
                count[(f"{axis}:{cls}", verdict)] += 1
                if verdict == "different":
                    bad.append(
                        {
                            "file": rel,
                            "page": fig.get("name"),
                            "layer": idx + 1,
                            "axis": axis,
                            "class": cls,
                            "detail": detail,
                        }
                    )
    for k, v in sorted(count.items()):
        print(f"{k[0]:16s} {k[1]:10s} {v}")
    if a.out:
        Path(a.out).write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
