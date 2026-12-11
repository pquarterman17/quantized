"""Variant families for the split violin and the marginal strip kinds (wave 35 follow-up).

* ``split_violin`` (ledger F-130): the menu's ``Plot > Statistical > Split Violin`` needs at
  least two columns with the LAST one a categorical column of two levels (Origin's own menu
  text, ``Localization/E/PlotMenuInfoStats.txt``). The wave-25 specimen had no group column,
  so ``worksheet -p 263 ViolinSplit`` returned False and the fallback drew full violins.
  Every variant here starts from the same Y columns and changes one thing about the group.
* ``marginal_strips``: ``plot_marginal`` takes ``top`` / ``right`` strip kinds (hist,
  stacked_hist, box, violin, dist, dist_fill, histo_curve) and ``rugs``. The control is the
  wave-25 histogram / histogram plot; each variant changes ONE setting.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from variant_data import DATA_KINDS, DataSpec
from variant_types import Family, Variant

ROWS = 40


def _rng() -> np.random.Generator:
    return np.random.default_rng(35)


def _ys(ny: int) -> list[list[Any]]:
    r = _rng()
    return [
        [round(float(v), 4) for v in r.normal(mu, sd, ROWS)]
        for mu, sd in ((10, 2), (13, 3), (8, 1.5))[:ny]
    ]


def _split(ny: int, groups: list[str]) -> list[list[Any]]:
    return [*_ys(ny), groups]


def _alternating(ny: int) -> list[list[Any]]:
    return _split(ny, ["lo", "hi"] * (ROWS // 2))


def _swapped(ny: int) -> list[list[Any]]:
    return _split(ny, ["hi", "lo"] * (ROWS // 2))


def _block(ny: int) -> list[list[Any]]:
    return _split(ny, ["lo"] * (ROWS // 2) + ["hi"] * (ROWS // 2))


def _uneven(ny: int) -> list[list[Any]]:
    """30 rows of one level and 10 of the other, interleaved: the group is not row parity."""
    g = ["lo" if i % 4 else "hi" for i in range(ROWS)]
    return _split(ny, g)


def _named(ny: int) -> list[list[Any]]:
    """Level names no other object holds, so the file can be searched for them."""
    return _split(ny, ["lvlalpha", "lvlbeta"] * (ROWS // 2))


def _shifted(ny: int) -> list[list[Any]]:
    """An X-like row-number column BEFORE the Y columns: the group is column ``ny + 2``."""
    return [[float(i) for i in range(1, ROWS + 1)], *_split(ny, ["lo", "hi"] * (ROWS // 2))]


def _trailing(ny: int) -> list[list[Any]]:
    """An unselected numeric column AFTER the group: the group is not the sheet's last."""
    return [*_split(ny, ["lo", "hi"] * (ROWS // 2)), [float(i) for i in range(1, ROWS + 1)]]


def _no_group(ny: int) -> list[list[Any]]:
    return _ys(ny)


DATA_KINDS.update(
    {
        "split_alt": _alternating,
        "split_swapped": _swapped,
        "split_block": _block,
        "split_uneven": _uneven,
        "split_named": _named,
        "split_shifted": _shifted,
        "split_trailing": _trailing,
        "split_nogroup": _no_group,
    }
)


def _spec(kind: str, ny: int) -> DataSpec:
    extra = {"split_nogroup": 0, "split_trailing": 2}.get(kind, 1)
    desig = (1,) * (ny + extra)
    if kind == "split_shifted":
        desig = (4, *desig)
    return DataSpec(kind, ny, desig)


_SPLIT_CMD = ("worksheet -p 263 ViolinSplit;",)

SPLIT_VIOLIN = Family(
    "split_violin",
    _spec("split_alt", 2),
    _SPLIT_CMD,
    (
        Variant("split", note="Y1, Y2, group (lo/hi alternating rows)"),
        Variant(
            "violin_full",
            data=_spec("split_nogroup", 2),
            base=("worksheet -p 206 Violin;",),
            note="negative control: the same two Y columns as a plain violin, no group column",
        ),
        Variant(
            "split_levels_swapped",
            data=_spec("split_swapped", 2),
            note="the first row's level is hi instead of lo (same Y data)",
        ),
        Variant(
            "split_block",
            data=_spec("split_block", 2),
            note="lo rows 1-20 then hi rows 21-40: the grouping is by value, not row parity",
        ),
        Variant(
            "split_uneven",
            data=_spec("split_uneven", 2),
            note="30 lo rows and 10 hi rows",
        ),
        Variant(
            "split_three_y",
            data=_spec("split_alt", 3),
            note="three Y columns plus the group",
        ),
        Variant(
            "split_named",
            data=_spec("split_named", 2),
            base=(
                "win -a {book}; wks.col3.lname$ = GRPCOLNAME; worksheet -s 1 0 3 0;",
                *_SPLIT_CMD,
            ),
            note="group column long name GRPCOLNAME and levels lvlalpha / lvlbeta: searchable",
        ),
        Variant(
            "split_shifted",
            data=_spec("split_shifted", 2),
            base=("win -a {book}; wks.col1.type = 4; worksheet -s 2 0 4 0;", *_SPLIT_CMD),
            note="a row-number column first, then Y1, Y2, group: the group is column 4",
        ),
        Variant(
            "split_trailing",
            data=_spec("split_trailing", 2),
            base=("win -a {book}; wks.col4.type = 1; worksheet -s 1 0 3 0;", *_SPLIT_CMD),
            note="Y1, Y2, group, then an unselected numeric column: the group is column 3 of 4",
        ),
        Variant(
            "split_one_y",
            data=_spec("split_alt", 1),
            note="one Y column plus the group",
        ),
    ),
    (),
    "split violin from Y columns and a trailing two-level group column; full violin control",
    extra_trees=("0:1",),
)


def _marg(*args: str) -> tuple[str, ...]:
    return ("plot_marginal iy:=[{book}]1!(1:2) " + " ".join(args) + ";",)


MARGINAL_STRIPS = Family(
    "marginal_strips",
    DataSpec("xy", 1),
    _marg("top:=hist", "right:=hist", "rugs:=0"),
    (
        Variant("hist_hist", note="control: histogram strips, no rugs"),
        Variant("box_box", base=_marg("top:=box", "right:=box", "rugs:=0"), note="box strips"),
        Variant(
            "box_top_hist_right",
            base=_marg("top:=box", "right:=hist", "rugs:=0"),
            note="only the top strip changed to box",
        ),
        Variant(
            "hist_top_box_right",
            base=_marg("top:=hist", "right:=box", "rugs:=0"),
            note="only the right strip changed to box",
        ),
        Variant(
            "hist_hist_rugs",
            base=_marg("top:=hist", "right:=hist", "rugs:=1"),
            note="histogram strips with rugs shown",
        ),
        Variant(
            "box_box_rugs",
            base=_marg("top:=box", "right:=box", "rugs:=1"),
            note="box strips with rugs shown",
        ),
        Variant(
            "violin_violin",
            base=_marg("top:=violin", "right:=violin", "rugs:=0"),
            note="violin strips",
        ),
        Variant(
            "dist_dist",
            base=_marg("top:=dist", "right:=dist", "rugs:=0"),
            note="distribution-curve strips",
        ),
        Variant(
            "stacked_hist_both",
            base=_marg("top:=stacked_hist", "right:=stacked_hist", "rugs:=0"),
            note="stacked-histogram strips",
        ),
        Variant(
            "hist_top_only",
            base=_marg("top:=hist", "right:=-1", "rugs:=0"),
            note="top strip only (right = none)",
        ),
    ),
    (),
    "marginal scatter with each strip kind and rugs; histogram strips are the control",
    extra_trees=("1:0", "2:0"),
)

FAMILIES_E: tuple[Family, ...] = (SPLIT_VIOLIN, MARGINAL_STRIPS)
