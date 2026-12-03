"""Recipe table for the BOX-settings specimens (wave 49, ``box-settings`` lane): family ``box``.

ONE setting changes per specimen, through the format-tree apply (``qz_tree.c``), on the plain Box
template of two columns (``variant_data.BOX_SKEW``: a skewed column, so every percentile rule gives
another quartile, and a column with one outlier). The settings live in two places:

* the LAYER's ``Histogram/BoxChart`` (box style and range, whisker range and coefficient,
  outliers, the box type "box / dots / both") and ``Histogram/Percentile`` (which of mean, median,
  1 %, 99 %, min, max are drawn as symbols);
* the PLOT's tree, which for a plot in a group is ``Groups/All`` (the quantile method
  ``Computation/Interpolate``, box width, fill and edge colours).

Every variant records Origin's read-back of the changed node (``readback_matches_ask``) and its
picture (``specimen.png``); the saved ``specimen.opju`` is what the decoder is proven against.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

LAYER = "Page/Layers/All/Histogram"
GROUP = "Page/Layers/All/Groups/All"

_LAYER_READS = {
    "box_style": "BoxChart/BoxStyle",
    "box_range": "BoxChart/BoxRange",
    "whisker_range": "BoxChart/WhiskerRange",
    "whisker_coeff": "BoxChart/WhiskerCoeff",
    "box_type": "BoxChart/BoxType",
    "outliers": "BoxChart/Outliers",
    "enable_mean": "Percentile/EnableMean",
    "enable_median": "Percentile/EnableMedian",
    "enable_1": "Percentile/Enable1",
    "enable_99": "Percentile/Enable99",
    "enable_min": "Percentile/EnableMin",
    "enable_max": "Percentile/EnableMax",
}
READS = tuple(Read(k, "lbox", p) for k, p in _LAYER_READS.items()) + (
    Read("interpolate", "fmt", f"0:0|{GROUP}/Computation/Interpolate"),
)


def _layer(name: str, key: str, value: float, note: str = "") -> Variant:
    return Variant(
        name,
        steps=(f"lbox {_LAYER_READS[key]}={value:g}",),
        asked={key: float(value)},
        note=note,
    )


def _all() -> tuple[Variant, ...]:
    v: list[Variant] = [Variant("control", note="the Box template as plotted")]
    # control through the same apply path, so a variant's diff is the setting alone
    v.append(
        Variant(
            "control_applied",
            steps=(f"lbox {_LAYER_READS['outliers']}=1",),
            asked={"outliers": 1.0},
            note="control THROUGH the format-tree apply",
        )
    )
    v += [_layer("outliers_0", "outliers", 0)]
    v += [_layer(f"whisker_range_{n}", "whisker_range", n) for n in (0, 1, 2, 3, 4, 5, 7, 8, 9)]
    v += [_layer(f"whisker_coeff_{c}", "whisker_coeff", c) for c in (1, 3)]
    v += [_layer(f"box_range_{n}", "box_range", n) for n in (0, 1, 3, 4, 5)]
    v += [_layer(f"box_type_{n}", "box_type", n) for n in (1, 2, 3, 4, 5)]
    v += [_layer(f"box_style_{n}", "box_style", n) for n in (0, 2, 3, 4)]
    v += [_layer("mean_off", "enable_mean", 0), _layer("mean_on", "enable_mean", 1)]
    v += [_layer("median_on", "enable_median", 1)]
    v += [_layer(f"{k}_on", f"enable_{k}", 1) for k in ("1", "99", "min", "max")]
    v += [
        Variant(
            f"interpolate_{n}",
            steps=(f"fmt 0:0 {GROUP}/Computation/Interpolate {n}",),
            asked={"interpolate": float(n)},
            note="the box quantile rule (plot level, -1 = the project's setting)",
        )
        for n in (0, 1, 2, 3, 4)
    ]
    v += _looks()
    return tuple(v)


def _plot(name: str, path: str, value: str, key: str, ask: float | None = None) -> Variant:
    """One plot-level look (a group's tree) set through the format-tree apply."""
    return Variant(
        name,
        steps=(f"fmt 0:0 {GROUP}/{path} {value}",),
        asked={} if ask is None else {key: ask},
        reads=(Read(key, "fmt", f"0:0|{GROUP}/{path}"),),
    )


def _looks() -> list[Variant]:
    """Colours, symbols and line looks (wave 49, step 3): which byte of ``_BCO2`` or of the plot
    record each one is. Colours are Origin's own packed ``color(r, g, b)``."""
    red, blue = "rgb:220,30,30", "rgb:30,60,220"
    out = [
        _plot("box_fill_red", "Patterns/All/Fill/FillColor", red, "box_fill"),
        _plot("box_fill_blue", "Patterns/All/Fill/FillColor", blue, "box_fill"),
        _plot("box_edge_red", "Patterns/All/Border/Color", red, "box_edge"),
        _plot("box_edge_width_3", "Patterns/All/Border/Width", "3", "box_edge_width", 3.0),
        _plot("whisker_line_red", "BoxChart/Lines/WhiskerVertLineColor", red, "whisker_color"),
        _plot("median_line_red", "BoxChart/Lines/MedianLineColor", red, "median_color"),
        _plot("box_width_80", "BoxChart/BoxWidth", "80", "box_width", 80.0),
        _plot("mean_shape_3", "BoxChart/Percentile/ShapeMean", "3", "mean_shape", 3.0),
        _plot("fill_transparency_50", "Patterns/All/Transparency", "50", "transparency", 50.0),
    ]
    for key in ("FillColor", "EdgeColor"):
        out.append(
            Variant(
                f"symbol_{key[:-5].lower()}_set",
                steps=(f"lbox Percentile/{key}=2",),
                asked={f"pct_{key}": 2.0},
                reads=(Read(f"pct_{key}", "lbox", f"Percentile/{key}"),),
            )
        )
    out.append(
        Variant(
            "symbol_size_12",
            steps=("lbox Percentile/Size=12",),
            asked={"pct_size": 12.0},
            reads=(Read("pct_size", "lbox", "Percentile/Size"),),
        )
    )
    return out


BOX = Family(
    "box",
    DataSpec("box_skew", 2),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, two columns; one layer or plot setting changed per specimen",
)

FAMILIES_D: tuple[Family, ...] = (BOX,)
