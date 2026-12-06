"""A box plot freed from ``sheet_x_not_found`` is kept only where its box is the app's (F-801).

``opju_figure_curves`` frees a row-less plot from the sheet-has-no-X omission and tags the curve
``xFree``. The tag is judged here, after the box settings are read (``opju_stat_box_settings``):
the curve stays only when the layer's settings read AND the box is the app's (box range 25 to 75
percent, the plain box style, a whisker rule the stage maps). Otherwise it is left out as
``box_rule_not_the_apps`` with the other omissions of its figure. Origin 2026b COM
(``box_numbers_oracle``) puts Graph10 / Graph10A of ``Degree of impact`` (whisker 1.5 IQR) on the
app's numbers (quartiles, whisker ends, outliers, 12 of 12 plots equal), and Graph4A (whisker SE
and a box that is not 25 to 75) not: it stays left out.

Pure library: figures in, figures out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_curve_sheets import without_captions, without_positions
from quantized.io.origin_project.opju_stat_box_settings import WHISKER_DIFFERS

__all__ = ["BOX_RULE_NOT_THE_APPS", "settle_x_free_boxes"]

BOX_RULE_NOT_THE_APPS = "box_rule_not_the_apps"


def settle_x_free_boxes(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with the ``xFree`` tag removed from every curve, and the tagged curves of a figure
    whose box settings are unread or not the app's moved to ``curve_sheet_omitted``."""
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = fig.get("curves") or []
        if not any(c.get("xFree") for c in curves):
            out.append(fig)
            continue
        plain = [{k: v for k, v in c.items() if k != "xFree"} for c in curves]
        if "stat_box" in fig and not fig.get(WHISKER_DIFFERS):
            out.append({**fig, "curves": plain})
            continue
        drop = {i for i, c in enumerate(curves) if c.get("xFree")}
        notes = list(fig.get("curve_sheet_omitted") or [])
        for i in sorted(drop):
            c = curves[i]
            base = str(c["book"]).partition("@")[0]
            notes.append(
                {
                    "book": base,
                    "x": str(c.get("x", "")),
                    "y": str(c["y"]),
                    "recorded": str(c["book"]) if "@" in str(c["book"]) else "",
                    "reason": BOX_RULE_NOT_THE_APPS,
                }
            )
        kept = {k: v for k, v in fig.items() if k != WHISKER_DIFFERS}
        out.append(
            {
                **kept,
                "curves": without_positions(plain, drop),
                "legend_labels": without_captions(fig.get("legend_labels") or [], drop),
                "curve_sheet_omitted": notes,
            }
        )
    return out
