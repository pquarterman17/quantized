"""Recipe table for the ``hist_layer`` variant specimens (wave 36, ``hist-specimens`` lane).

The shape of the SOP_meas pages whose histogram layers are left out today: layer 1 an XY
scatter, layer 2 (a separate strip below it) a plot-219 histogram of three overlaid
columns. Every variant changes ONE property of that base and reads back Origin's own
state: the layer's Histogram node (``qz_hist.c``: AutoBin, BinBegin, BinEnd, BinSize,
DataHeight), layer 2's axis ranges and title, its frame, and Origin's ``freqcounts`` of each
column on the same bins (``variant_hist.freq_counts``).

Findings that shaped the recipes (probed in Origin 2026b, recorded in the PR body):

* ``plotxy iy:=<one column> plot:=219 ogl:=2`` once per column draws a histogram in layer
  2. ONE call with a three-column range does not: it reads the range as X, Y, error.
* The bins are set through ``qz_lhist_apply`` (a Tree applied to the layer, as Origin's own
  Stats code does), with ``AutoBin=0`` first; writing the Histogram node directly is lost.
* ``DataHeight`` takes 0 Count, 1 Relative Frequency, 2 Density; 3 and up draw an empty plot.
* ``worksheet -pk 219 HistStacked`` builds the same trees and the same picture as ``Hist``
  here, so it is not how a stacked histogram is made.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

LAYER2 = "1:-1|Page/Layers/All"
BINS = "AutoBin=0,BinBegin=-30,BinEnd=80,BinSize=20"
_COLOURS = ("color(220,30,30)", "color(30,160,60)", "color(30,60,220)")


_REFRESH = (
    'qz_lhist_apply("%H", 1, "DataHeight=1");',
    'qz_lhist_apply("%H", 1, "DataHeight=0");',
)


def _hist(*cols: int) -> tuple[str, ...]:
    """Base commands: scatter in layer 1, a histogram of ``cols`` in a strip below as layer 2."""
    return (
        "worksheet -s 1 0 2 0;",
        "worksheet -p 201 Scatter;",
        "layer -n;",
        *(f"plotxy iy:=[{{book}}]1!{c} plot:=219 ogl:=2;" for c in cols),
        f'qz_lhist_apply("%H", 1, "{BINS}");',
        "page.active = 2; layer.unit = 1; layer.top = 60; layer.height = 30;",
        *(
            f"layer.plot = {i}; layer.plot{i}.color = {_COLOURS[i - 1]};"
            for i in range(1, len(cols) + 1)
        ),
        "page.active = 1; layer.unit = 1; layer.top = 10; layer.height = 40;",
        # The plot record's (begin, end, width) is refreshed only when the histogram is
        # REDRAWN by a data-height change: a project saved after applying the bins alone held
        # the AUTO bins (-30, 90, 10) although Origin drew and read back 20-wide ones. Toggle
        # the data height away and back (the final state is Count) so the record is rewritten.
        *_REFRESH,
    )


def _apply(tags: str) -> str:
    return f'qz_lhist_apply("{{page}}", 1, "{tags}");'


def _norm(name: str, value: int, note: str) -> Variant:
    return Variant(
        name,
        steps=(_apply(f"DataHeight={value}"),),
        asked={"data_height": float(value)},
        note=note,
    )


def _node(key: str, tag: str) -> Read:
    return Read(key, "n", f'qz_lhist_get("%H", 1, "{tag}")')


_PERCENT = (
    "Origin's Data Height list has Count (0), Relative Frequency (1, a fraction: 3 of 14 is "
    "0.214) and Density (2); value 3 and up draw an empty plot. There is no percent option, "
    "so a percent specimen cannot be made without inventing one"
)


def _redraw(tags: str, end: int = 0) -> tuple[str, ...]:
    """Apply ``tags`` then redraw (data height away and back to ``end``) so the plot record is
    rewritten with the new state; the project then saves what Origin reads back."""
    other = 1 if end == 0 else 0
    return (_apply(tags), _apply(f"DataHeight={other}"), _apply(f"DataHeight={end}"))


_SMALL = DataSpec("hist_small", 3)
_A8_NOTE = "candidate for the `04 a8 00` entry of ledger F-280 (SOP_meas carriers)"
_A8_VARIANTS = (
    Variant(
        "bins_m5_5",
        steps=_redraw("BinBegin=-5,BinEnd=40,BinSize=5"),
        asked={"bin_begin": -5.0, "bin_end": 40.0, "bin_size": 5.0},
        note=f"AutoBin 0, explicit bins -5, 40, 5. {_A8_NOTE}",
    ),
    Variant(
        "begin_m5",
        steps=_redraw("BinBegin=-5"),
        asked={"bin_begin": -5.0},
        note=f"AutoBin 0, only the begin moved to -5. {_A8_NOTE}",
    ),
    Variant(
        "size_5",
        steps=_redraw("BinSize=5"),
        asked={"bin_size": 5.0},
        note=f"AutoBin 0, only the width moved to 5. {_A8_NOTE}",
    ),
    *(
        Variant(
            f"size_{label}",
            steps=_redraw(f"BinSize={width}"),
            asked={"bin_size": float(width)},
            note=f"AutoBin 0, only the width moved to {width}: which widths write the entry",
        )
        for label, width in (
            ("0p5", 0.5),
            ("1", 1),
            ("2", 2),
            ("3", 3),
            ("4", 4),
            ("6", 6),
            ("7p5", 7.5),
            ("8", 8),
            ("10", 10),
            ("15", 15),
            ("25", 25),
            ("50", 50),
        )
    ),
    Variant(
        "size_5_prob",
        steps=_redraw("BinSize=5", end=1),
        asked={"bin_size": 5.0, "data_height": 1.0},
        note="width 5 AND Data Height = Relative Frequency: both entries, and their order",
    ),
    Variant(
        "size_5_density",
        steps=_redraw("BinSize=5", end=2),
        asked={"bin_size": 5.0, "data_height": 2.0},
        note="width 5 AND Data Height = Density",
    ),
    Variant(
        "autobin_on",
        steps=_redraw("AutoBin=1"),
        asked={"auto_bin": 1.0},
        note=f"AutoBin 1 on the base data (automatic bins differ from -5, 40, 5). {_A8_NOTE}",
    ),
    Variant(
        "autobin_on_prob",
        steps=_redraw("AutoBin=1", end=1),
        asked={"auto_bin": 1.0, "data_height": 1.0},
        note="AutoBin 1 on the base data (width 10) and Data Height = Relative Frequency: the "
        "control that separates the AutoBin shape of autobin_small_prob from the entry",
    ),
    Variant(
        "autobin_small",
        data=_SMALL,
        steps=_redraw("AutoBin=1"),
        asked={"auto_bin": 1.0},
        note=f"AutoBin 1 on data whose automatic bins should be -5, 40, 5. {_A8_NOTE}",
    ),
    Variant(
        "small_explicit",
        data=_SMALL,
        steps=_redraw("BinBegin=-5,BinEnd=40,BinSize=5"),
        asked={"bin_begin": -5.0, "bin_end": 40.0, "bin_size": 5.0},
        note=f"the same data as autobin_small with AutoBin 0 and bins -5, 40, 5. {_A8_NOTE}",
    ),
    Variant(
        "autobin_small_prob",
        data=_SMALL,
        steps=_redraw("AutoBin=1", end=1),
        asked={"auto_bin": 1.0, "data_height": 1.0},
        note="autobin_small with Data Height = Relative Frequency: are both entries written?",
    ),
)


HIST_LAYER = Family(
    "hist_layer",
    DataSpec("hist", 3),
    _hist(2, 3, 4),
    (
        Variant("base", note="control: bins -30, 80, 20 (5.5 bins), count, overlaid, strip"),
        Variant(
            "end_whole",
            steps=(_apply("BinEnd=90"), _apply("DataHeight=1"), _apply("DataHeight=0")),
            asked={"bin_end": 90.0},
            note="end 90: the bin count is whole; the control for the last-bin question",
            reads=(Read("freq_B", "freq", "2,-30,90,20"), Read("freq_C", "freq", "3,-30,90,20")),
        ),
        _norm("norm_probability", 1, "Data Height = Relative Frequency (a fraction)"),
        _norm("norm_density", 2, "Data Height = Density"),
        Variant("norm_percent", not_exercised=_PERCENT),
        Variant(
            "stacked",
            steps=("fmt 1:-1 Page/Layers/All/Stack/Offset 1",),
            asked={"stack_offset": 1.0},
            note="layer 2 Stack/Offset 1 (the only Stack node that moved the y range); NOT "
            "shown to stack histograms, the PNG is the evidence",
            reads=(Read("stack_offset", "fmt", f"{LAYER2}/Stack/Offset"),),
        ),
        Variant(
            "inset",
            steps=(
                "page.active = 2; layer.left = 20; layer.top = 18; layer.width = 30; "
                "layer.height = 14;",
            ),
            asked={"l2_left": 20.0},
            note="layer 2 placed INSIDE layer 1's frame (layer.left/top/width/height)",
        ),
        Variant(
            "one_column",
            base=_hist(2),
            note="layer 2 holds ONE column (B): its bar heights show which edge a value on a "
            "boundary falls into (left-closed 1,3,3,3,3,1; right-closed 2,3,3,3,1,1)",
            reads=(Read("freq_B", "freq", "2,-30,80,20"),),
        ),
        *_A8_VARIANTS,
    ),
    (
        _node("auto_bin", "AutoBin"),
        _node("bin_begin", "BinBegin"),
        _node("bin_end", "BinEnd"),
        _node("bin_size", "BinSize"),
        _node("data_height", "DataHeight"),
        Read("l2_x_from", "fmt", f"{LAYER2}/Axes/X/Scale/From"),
        Read("l2_x_to", "fmt", f"{LAYER2}/Axes/X/Scale/To"),
        Read("l2_y_from", "fmt", f"{LAYER2}/Axes/Y/Scale/From"),
        Read("l2_y_to", "fmt", f"{LAYER2}/Axes/Y/Scale/To"),
        Read("l2_y_title", "fmt", f"{LAYER2}/Axes/Y/Titles/LeftTitle/Text"),
        Read("l2_left", "fmt", f"{LAYER2}/Dimension/Left"),
        Read("l2_top", "fmt", f"{LAYER2}/Dimension/Top"),
        Read("l2_width", "fmt", f"{LAYER2}/Dimension/Width"),
        Read("l2_height", "fmt", f"{LAYER2}/Dimension/Height"),
        Read("freq_B", "freq", "2,-30,80,20"),
        Read("freq_C", "freq", "3,-30,80,20"),
        Read("freq_D", "freq", "4,-30,80,20"),
    ),
    "histogram layer on a multi-layer page: bins, closure, last bin, normalisation, stack, inset",
    extra_trees=("1:-1", "1:0", "hist:1"),
)

FAMILIES_C: tuple[Family, ...] = (HIST_LAYER,)
