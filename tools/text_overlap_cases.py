# ruff: noqa: E501
"""The figures of the text-overlap gallery: payload builders for the real export routes.

``CASES`` maps a name to ``(route, builder(width_in, height_in) -> request body)``; the driver
is ``text_overlap_gallery``. Statistics plots, bars with brackets, maps, polar, Smith, radar, a
page of panels, three Y axes, a broken axis, a top axis and an inset among them.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

LONG = "Book7: Nuclear, Book2: Nuclear, Book6: Nuclear, Book10: Nuclear, Book11: Nuclear"


def ds(
    n: int = 40,
    ch: int = 2,
    names: tuple[str, ...] = ("Intensity", "Counts"),
    units: tuple[str, ...] = ("cps", "a.u."),
    xs: list[float] | None = None,
) -> dict[str, Any]:
    x = xs or [0.5 + i * 0.25 for i in range(n)]
    vals = [[math.sin(v + c) * (c + 1) * 100 + 150 * (c + 1) for c in range(ch)] for v in x]
    return {
        "time": x,
        "values": vals,
        "labels": list(names[:ch]),
        "units": list(units[:ch]),
        "metadata": {"x_column_name": "Q", "x_column_unit": "1/nm"},
    }


def xy(**kw: Any) -> dict[str, Any]:
    base: dict[str, Any] = {"dataset": ds(), "y_keys": [0]}
    base.update(kw)
    return base


def stat(kind: str, **kw: Any) -> dict[str, Any]:
    data = [[1.0 + i * 0.3 + (j % 5) * 0.5 for j in range(12)] for i in range(3)]
    base: dict[str, Any] = {
        "kind": kind,
        "data": data,
        "labels": ["A", "B", "C"],
        "x_label": "g",
        "y_label": "v",
    }
    base.update(kw)
    return base


def cat(**kw: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "groups": ["As deposited", "325 C", "525 C"],
        "series": ["Hex", "Hc"],
        "values": [[4.8, 3.0], [7.8, 5.0], [12.5, 6.0]],
        "errors": [[0.7, 0.3], [0.2, 0.4], [0.3, 0.5]],
        "counts": [[10, 10], [10, 10], [10, 10]],
        "x_label": "Sample annealing condition",
        "y_label": "Hex (mT)",
    }
    base.update(kw)
    return base


def grid_map(kind: str = "contourf", **kw: Any) -> dict[str, Any]:
    xa = [i * 0.5 for i in range(20)]
    ya = [j * 0.5 for j in range(16)]
    z = [[math.sin(x) * math.cos(y) for x in xa] for y in ya]
    base: dict[str, Any] = {
        "x_axis": xa,
        "y_axis": ya,
        "z_grid": z,
        "kind": kind,
        "x_label": "X (nm)",
        "y_label": "Y (nm)",
        "z_label": "Intensity (a.u.)",
        "title": "Map",
    }
    base.update(kw)
    return base


def page(panels: list[dict[str, Any]], rows: int, cols: int, **kw: Any) -> dict[str, Any]:
    out: dict[str, Any] = {"rows": rows, "cols": cols, "panels": panels}
    out.update(kw)
    return out


def _p(r: int, c: int, **fig: Any) -> dict[str, Any]:
    return {"figure": xy(**fig), "row": r, "col": c}


# name -> (route, builder(w_in, h_in) -> payload, takes_size)
Case = tuple[str, Callable[[float, float], dict[str, Any]]]
CASES: dict[str, Case] = {
    "xy": (
        "figure",
        lambda w, h: xy(width_in=w, height_in=h, x_label="Q (1/nm)", y_label="Intensity (cps)"),
    ),
    "xy-longtitle": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            y_label=LONG,
            x_label="2 theta (deg)",
            title="A long title of the figure that goes on and on and on",
        ),
    ),
    "xy-units": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            y_label="Magnetic moment (10^-6 emu/cm^2)",
            x_label="Magnetic field (mT)",
        ),
    ),
    "xy-log": ("figure", lambda w, h: xy(width_in=w, height_in=h, x_scale="log", y_scale="log")),
    "xy-y2": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            y_keys=[0, 1],
            y2_keys=[1],
            y_label="Left axis title",
            y2_label="Right axis title",
        ),
    ),
    "xy-y2-long": (
        "figure",
        lambda w, h: xy(
            width_in=w, height_in=h, y_keys=[0, 1], y2_keys=[1], y_label=LONG, y2_label=LONG
        ),
    ),
    "xy-legend": ("figure", lambda w, h: xy(width_in=w, height_in=h, y_keys=[0, 1])),
    "xy-bigfont": (
        "figure",
        lambda w, h: xy(
            width_in=w, height_in=h, y_keys=[0, 1], overrides={"font_size": 18}, y_label=LONG
        ),
    ),
    "polar": ("figure", lambda w, h: xy(width_in=w, height_in=h, polar={})),
    "polar-rad": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            y_keys=[0, 1],
            polar={
                "theta_unit": "rad",
                "theta_label_unit": "rad",
                "legend": {"show": True},
            },
        ),
    ),
    "radar": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            dataset=ds(5),
            y_keys=[0, 1],
            polar={
                "radar": {
                    "spoke_deg": [90, 18, -54, -126, 162],
                    "scales": [[0, 10]] * 5,
                    "names": ["Strength", "Ductility", "Hardness", "Conductivity", "Density"],
                    "curve_names": ["Intensity", "Counts"],
                    "label_spokes": [0],
                    "ring_labels": [["0", "2", "4", "6", "8", "10"]],
                }
            },
        ),
    ),
    "smith": (
        "figure",
        lambda w, h: xy(
            width_in=w,
            height_in=h,
            dataset=ds(40),
            y_keys=[0, 1],
            polar={
                "smith": {
                    "gamma": [[0.02 * i - 0.4, 0.2] for i in range(40)],
                    "circles": [{"cx": 0.0, "cy": 0.0, "r": 1.0}, {"cx": 0.5, "cy": 0.0, "r": 0.5}],
                    "labels": [
                        {"x": 0.5, "y": 0.0, "text": "1"},
                        {"x": -1.0, "y": 0.0, "text": "0", "ha": "right"},
                    ],
                    "name": "S11",
                    "caption": "z = (R + j X) / Z0, Z0 = 50 ohm",
                    "note": "12 points outside the unit circle",
                }
            },
        ),
    ),
    "stat-box": ("statplot-figure", lambda w, h: stat("box", width_in=w, height_in=h)),
    "stat-box-n": (
        "statplot-figure",
        lambda w, h: stat("box", show_n=True, width_in=w, height_in=h),
    ),
    "stat-violin": ("statplot-figure", lambda w, h: stat("violin", width_in=w, height_in=h)),
    "stat-hist": ("statplot-figure", lambda w, h: stat("histogram", width_in=w, height_in=h)),
    "stat-qq": ("statplot-figure", lambda w, h: stat("qq", width_in=w, height_in=h)),
    "stat-strip": ("statplot-figure", lambda w, h: stat("strip", width_in=w, height_in=h)),
    "stat-cdf": ("statplot-figure", lambda w, h: stat("cdf", width_in=w, height_in=h)),
    "bar": ("categorical-figure", lambda w, h: cat(width_in=w, height_in=h)),
    "bar-counts": (
        "categorical-figure",
        lambda w, h: cat(
            width_in=w,
            height_in=h,
            series=["Hex"],
            values=[[4.8], [7.8], [12.5]],
            errors=[[0.7], [0.2], [0.3]],
            counts=[[10], [10], [10]],
        ),
    ),
    "bar-brackets": (
        "categorical-figure",
        lambda w, h: cat(
            width_in=w,
            height_in=h,
            series=["Hex"],
            values=[[4.8], [7.8], [12.5]],
            errors=[[0.7], [0.2], [0.3]],
            counts=[[10], [10], [10]],
            caveat="Error bars: SE of the mean. Tukey HSD (all pairs, p adjusted), familywise alpha = 0.05; * p<0.05 ** p<0.01 *** p<0.001 **** p<0.0001; n.s. not drawn",
        ),
    ),
    "bar-stacked": ("categorical-figure", lambda w, h: cat(width_in=w, height_in=h, stacked=True)),
    "contour": ("map-figure", lambda w, h: grid_map("contourf", width_in=w, height_in=h)),
    "heatmap": ("map-figure", lambda w, h: grid_map("heatmap", width_in=w, height_in=h)),
    "surface3d": ("map-figure", lambda w, h: grid_map("surface", width_in=w, height_in=h)),
    "page-2x2": (
        "figure-page",
        lambda w, h: page(
            [
                _p(i // 2, i % 2, y_label=LONG if i % 2 == 0 else "Y (a.u.)", x_label="Z (nm)")
                for i in range(4)
            ],
            2,
            2,
            width_in=w * 1.4,
            height_in=h * 1.4,
        ),
    ),
    "page-2x2-small": (
        "figure-page",
        lambda w, h: page(
            [
                _p(
                    i // 2,
                    i % 2,
                    y_label="Intensity (cps)",
                    x_label="Q (1/nm)",
                    title="panel title",
                )
                for i in range(4)
            ],
            2,
            2,
            width_in=w,
            height_in=h,
        ),
    ),
    "page-3x1": (
        "figure-page",
        lambda w, h: page(
            [_p(i, 0, y_label="Reflectivity (a.u.)", x_label="Q (1/nm)") for i in range(3)],
            3,
            1,
            width_in=w,
            height_in=h * 1.5,
        ),
    ),
    "page-stat": (
        "figure-page",
        lambda w, h: page(
            [{"stat": stat("box"), "row": 0, "col": 0}, {"figure": xy(), "row": 0, "col": 1}],
            1,
            2,
            width_in=w * 1.5,
            height_in=h,
        ),
    ),
}


def _many(kind: str, **kw: Any) -> dict[str, Any]:
    return stat(kind, **kw)


def _marks(w: float, h: float) -> dict[str, Any]:
    return stat(
        "box",
        width_in=w,
        height_in=h,
        show_n=True,
        comparisons={
            "note": "Tukey HSD (all pairs, p adjusted), familywise alpha = 0.05; * p<0.05 ** p<0.01 *** p<0.001",
            "brackets": [
                {"a": 0, "b": 1, "y": 3.39048, "label": "***"},
                {"a": 1, "b": 2, "y": 3.69048, "label": "****"},
                {"a": 0, "b": 2, "y": 4.224312, "label": "**"},
            ],
            "tick": 0.06032,
            "top": 4.749096,
        },
    )


LONGNAMES = [
    "As deposited at room temperature",
    "Annealed 325 C for one hour",
    "Annealed 525 C for two hours",
]
_HIST = [[1.0 + (i % 7) * 0.4 + (i % 3) * 0.2 for i in range(60)]]

CASES.update(
    {
        "stat-box-marks": ("statplot-figure", _marks),
        "stat-box-longnames": (
            "statplot-figure",
            lambda w, h: stat("box", labels=LONGNAMES, width_in=w, height_in=h),
        ),
        "stat-violin-longnames": (
            "statplot-figure",
            lambda w, h: stat("violin", labels=LONGNAMES, width_in=w, height_in=h, show_n=True),
        ),
        "stat-hist-fit": (
            "statplot-figure",
            lambda w, h: stat(
                "histogram", data=_HIST, labels=["x"], fit="norm", width_in=w, height_in=h
            ),
        ),
        "stat-qq-text": (
            "statplot-figure",
            lambda w, h: stat("qq", data=_HIST, labels=["x"], fit="norm", width_in=w, height_in=h),
        ),
        "stat-ridgeline": (
            "statplot-figure",
            lambda w, h: stat("ridgeline", width_in=w, height_in=h),
        ),
        "stat-pareto": (
            "statplot-figure",
            lambda w, h: stat(
                "pareto",
                data=[5.0, 3.0, 2.0, 1.0],
                labels=["Scratches", "Dents", "Misprints", "Others"],
                dist3={"type": "pareto", "count": False, "table": True},
                width_in=w,
                height_in=h,
            ),
        ),
        "stat-marginal": (
            "statplot-figure",
            lambda w, h: stat(
                "marginal",
                data=[[1.0 + i * 0.1 for i in range(30)], [2.0 + (i % 5) * 0.3 for i in range(30)]],
                labels=["x", "y"],
                width_in=w,
                height_in=h,
            ),
        ),
        "stat-facets": (
            "statplot-figure",
            lambda w, h: stat(
                "box",
                width_in=w,
                height_in=h,
                facets=[
                    {"label": "30 nm MnN", "data": stat("box")["data"], "labels": ["A", "B", "C"]},
                    {"label": "48 nm MnN", "data": stat("box")["data"], "labels": ["A", "B", "C"]},
                ],
            ),
        ),
        "bar-valuelabels": (
            "categorical-figure",
            lambda w, h: cat(
                width_in=w,
                height_in=h,
                series=["Hex"],
                values=[[4.8], [7.8], [12.5]],
                errors=[[0.7], [0.2], [0.3]],
                counts=[[10], [10], [10]],
                comparisons={
                    "note": "Tukey HSD",
                    "brackets": [
                        {"a": 0, "b": 1, "y": 10.820096, "label": "***"},
                        {"a": 1, "b": 2, "y": 15.620096, "label": "****"},
                        {"a": 0, "b": 2, "y": 18.066944, "label": "**"},
                    ],
                    "tick": 0.27648,
                    "top": 20.47232,
                },
            ),
        ),
        "colorbar-title": (
            "map-figure",
            lambda w, h: grid_map(
                "contourf",
                width_in=w,
                height_in=h,
                z_label="A long colour bar title (arb. units)",
                label_contours=True,
            ),
        ),
        "contour-labels": (
            "map-figure",
            lambda w, h: grid_map(
                "contour", width_in=w, height_in=h, label_contours=True, levels=18
            ),
        ),
        "xy-y3": (
            "figure",
            lambda w, h: xy(
                width_in=w,
                height_in=h,
                dataset=ds(
                    ch=3, names=("Intensity", "Counts", "Rate"), units=("cps", "a.u.", "1/s")
                ),
                y_keys=[0, 1, 2],
                y2_keys=[1],
                y_axes=[{"keys": [2], "label": "Third axis (1/s)"}],
                y_label="Left axis",
                y2_label="Right axis",
            ),
        ),
        "xy-ybreak": (
            "figure",
            lambda w, h: xy(
                width_in=w,
                height_in=h,
                y_fmt={"breaks": [[250, 330]]},
                x_label="Q (1/nm)",
                y_label="Intensity (cps)",
            ),
        ),
        "xy-top-axis": (
            "figure",
            lambda w, h: xy(
                width_in=w,
                height_in=h,
                x_fmt={"top": {"kind": "reciprocal", "title": "d (nm)"}},
                x_label="Q (1/nm)",
                y_label="Intensity",
            ),
        ),
        "xy-inset": (
            "figure",
            lambda w, h: xy(
                width_in=w,
                height_in=h,
                overrides={
                    "layers": [
                        {
                            "kind": "inset",
                            "at": [0.55, 0.15, 0.35, 0.3],
                            "mark": "line",
                            "x": {
                                "lim": [1, 5],
                                "scale": "linear",
                                "label": "Q (1/nm)",
                                "ticks": [1, 3, 5],
                                "tick_labels": ["1", "3", "5"],
                            },
                            "y": {
                                "lim": [0, 400],
                                "scale": "linear",
                                "label": "I",
                                "ticks": [0, 200, 400],
                                "tick_labels": ["0", "200", "400"],
                            },
                            "curves": [
                                {
                                    "x": [1, 2, 3, 4, 5],
                                    "y": [100, 300, 200, 350, 150],
                                    "color": "#cc0000",
                                }
                            ],
                        }
                    ]
                },
                x_label="Q (1/nm)",
                y_label="Intensity (cps)",
            ),
        ),
    }
)
