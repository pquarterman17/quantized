"""Judge each layer's legend (shown or not, entry count) against Origin's read-back (F-501).

Origin's own answers are ``legend_oracle/legends.json`` (``exist`` and ``show`` of the layer's
``Legend`` object and its raw text, from ``legend_oracle.py``); every project goes through the
real import. Per layer the first verdict is the legend itself, ``origin shows`` x ``we show``
(``show_legend`` is not ``False``); a layer Origin shows and we hide is WRONG and must be 0.
The second verdict, for layers where both show a plain (undotted) legend, is the entry count:
the distinct ``\\l(n)`` of Origin's text against our curves less ``legend_unlisted``.

    uv run python tools/plot_corpus/legend_presence_judge.py [--before] [--out FILE] [substring ...]

``--before`` ignores the new fields (the state before F-501: every layer showed its legend).
"""

from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_judge import ORACLE, _corpus_root  # noqa: E402
from score_import import import_specimen  # noqa: E402

_ENTRY = re.compile(r"\\l\((\d+)(\.\d+)?\)")


_TEXT_NAME = re.compile(r"Text\d*\Z")


def legend_texts(layer: dict[str, Any]) -> list[str]:
    r"""The texts Origin draws as the layer's legend: the object named ``Legend``, when it exists
    and is shown, and every shown ``Text`` / ``Text<n>`` object whose text holds ``\l(n)`` lines.

    Origin's own ``exist`` / ``show`` read-back asks for the object NAMED ``Legend`` and answers
    "no" on a legend copied from another graph (Origin names it ``Text6``): right about the
    name, wrong about the picture, so the objects of the layer judge here (F-640).
    """
    legend = layer.get("legend") or {}
    out = [str(legend.get("text", ""))] if legend.get("exists") and legend.get("show") else []
    for o in layer.get("objects") or []:
        if _TEXT_NAME.match(str(o.get("name"))) and o.get("show") and _ENTRY.search(o["text"]):
            out.append(str(o["text"]))
    return out


def judge_layer(fig: dict[str, Any], layer: dict[str, Any], before: bool) -> list[tuple[str, str]]:
    """``(kind, verdict)`` rows of one layer."""
    texts = legend_texts(layer)
    theirs = bool(texts)
    ours = before or fig.get("show_legend") is not False
    rows = [
        ("legend", f"origin {'shows' if theirs else 'hides'} / we {'show' if ours else 'hide'}")
    ]
    entries = [e for t in texts for e in _ENTRY.findall(t)]
    if not before and any(chr(92) + "l(" in str(a) for a in fig.get("annotations") or []):
        rows.append(("note", "legend text listed as a note"))
    if theirs and ours and entries and all(not dotted for _, dotted in entries):
        want = len({int(n) for n, _ in entries})
        curves = len(fig.get("curves") or [])
        got = curves if before else curves - len(fig.get("legend_unlisted") or [])
        # fewer: curves the import left out (not this module's); extra: a row Origin does not draw
        rows.append(("entries", "equal" if got == want else "fewer" if got < want else "extra"))
    return rows


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--before", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--root", default=str(_corpus_root()))
    ap.add_argument("only", nargs="*")
    a = ap.parse_args()
    oracle = json.loads((ORACLE / "legend_oracle" / "legends.json").read_text(encoding="utf-8"))
    count: collections.Counter[tuple[str, str]] = collections.Counter()
    bad: list[dict[str, Any]] = []
    for rel, ent in oracle.items():
        skip = rel == "_meta" or ent.get("status") != "ok"
        if skip or (a.only and not any(o in rel for o in a.only)):
            continue
        path = Path(a.root) / rel
        if not path.is_file():
            continue
        try:
            _books, figs, _ = import_specimen(path)
        except Exception as exc:  # a project that does not import judges nothing
            print("ERR", rel, repr(exc)[:80], file=sys.stderr)
            continue
        pages = {p["name"]: p for p in ent["pages"] if "layers" in p}
        for fig in figs:
            pg = pages.get(fig.get("name"))
            idx = int(fig.get("layer") or 0) - 1
            if pg is None or not 0 <= idx < len(pg["layers"]):
                continue
            for kind, verdict in judge_layer(fig, pg["layers"][idx], a.before):
                count[(kind, verdict)] += 1
                if verdict in ("origin shows / we hide", "extra", "legend text listed as a note"):
                    bad.append(
                        {
                            "file": rel,
                            "page": fig.get("name"),
                            "layer": idx + 1,
                            "kind": kind,
                            "verdict": verdict,
                        }
                    )
    for k, v in sorted(count.items()):
        print(f"{k[0]:8s} {k[1]:28s} {v}")
    if a.out:
        Path(a.out).write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
