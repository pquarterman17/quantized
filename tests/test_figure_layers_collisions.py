"""Every view of a plot with layers, at the two journal widths, collides with nothing.

A results table, an inset graph, an image and a legend on a single plot, stacked panels, an x-break
row, a y break, a facet grid and a page grid (the requests the app posts), at 6 in and 3.5 in:
no text box (tick labels, axis titles, the legend's and the table's text, an inset's tick labels)
meets another object's box, nothing leaves the page, and every table cell keeps padding at both
sides of its text.
"""

from __future__ import annotations

import base64
import io
import itertools
from typing import Any

import matplotlib.figure as mf
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.table import Table
from PIL import Image

from quantized.app import create_app

PAD_OF_FONT = 0.25
X = [float(v) for v in range(10)]
ALPHA = [1.0, 1.4, 1.8, 2.1, 2.5, 2.9, 3.2, 3.6, 3.9, 4.3]
BETA = [5.0, 4.6, 4.2, 3.9, 3.5, 3.1, 2.8, 2.4, 2.0, 1.7]
GAMMA = [2.0, 2.3, 2.6, 2.9, 3.2, 3.5, 3.8, 4.1, 4.4, 4.7]
DATASET = {
    "time": X,
    "values": [[a, b, g] for a, b, g in zip(ALPHA, BETA, GAMMA, strict=True)],
    "labels": ["Alpha", "Beta", "Gamma"],
    "units": ["", "", ""],
    "metadata": {},
}
ROWS = [
    ["Parameter", "Value"],
    ["m", "0.3630 ± 0.0035"],
    ["b", "1.036 ± 0.019"],
    ["R²", "0.99924"],
    ["Reduced χ²", "0.00103"],
]
AXIS = {"scale": "linear", "label": "", "ticks": [0.0, 4.0, 8.0], "tick_labels": ["0", "4", "8"]}
STYLES = [
    {"color": "#a785fc", "width": 1.5},
    {"color": "#04c5b5", "width": 1.5},
    {"color": "#eba941", "width": 1.5},
]


def _png() -> str:
    buf = io.BytesIO()
    Image.new("RGB", (24, 24), (200, 60, 120)).save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _layers(
    panel: tuple[int, int, int] | None = None,
    inset_at: tuple[float, float, float, float] = (0.5, 0.3, 0.3, 0.3),
    image_at: tuple[float, float, float, float] = (0.7, 0.06, 0.1, 0.1),
) -> list[dict[str, Any]]:
    """The table, the inset and the image; ``panel`` = the panel of each (a multi-panel figure)."""

    def on(i: int) -> dict[str, Any]:
        return {} if panel is None else {"panel": panel[i]}

    return [
        {
            "kind": "table",
            "at": [0.02, 0.02, 0.27, 0.2],
            "rows": ROWS,
            "header": True,
            "auto": True,
            **on(0),
        },
        {
            "kind": "inset",
            "at": list(inset_at),
            "mark": "line",
            "x": {**AXIS, "lim": [0.0, 9.0]},
            "y": {
                **AXIS,
                "lim": [1.0, 5.0],
                "ticks": [1.0, 3.0, 5.0],
                "tick_labels": ["1", "3", "5"],
            },
            "curves": [{"x": X, "y": BETA, "color": "#04c5b5"}],
            **on(1),
        },
        {"kind": "image", "at": list(image_at), "src": _png(), **on(2)},
    ]


def _flat(**over: Any) -> dict[str, Any]:
    overrides = {"legend": {"show": True, "loc": "auto"}, "grid": True, **over.pop("overrides", {})}
    return {
        "dataset": DATASET,
        "y_keys": [0, 1, 2],
        "series_styles": STYLES,
        "x_scale": "linear",
        "y_scale": "linear",
        "fmt": "png",
        "style": "default",
        "title": "",
        "overrides": overrides,
        **over,
    }


def _page(rows: int, panels: list[dict[str, Any]], **extra: Any) -> dict[str, Any]:
    return {
        "rows": rows,
        "cols": 1,
        "panels": panels,
        "fmt": "png",
        "style": "default",
        "label_format": "none",
        "link_x": True,
        **extra,
    }


def _stack() -> tuple[str, dict[str, Any]]:
    # each `at` is a fraction of its panel, as the frontend plan hands it over (lib/layerPanels)
    lay = _layers((0, 1, 1), inset_at=(0.5, 0.15, 0.22, 0.55), image_at=(0.85, 0.1, 0.08, 0.3))
    panels = []
    for r, ch in enumerate((0, 1, 2)):
        own = [
            {k: v for k, v in layer.items() if k != "panel"}
            for layer, p in zip(lay, (0, 1, 1), strict=True)
            if p == r
        ]
        figure = _flat(
            y_keys=[ch],
            series_styles=[STYLES[ch]],
            overrides={"legend": {"show": False}, **({"layers": own} if own else {})},
        )
        panels.append({"figure": figure, "row": r, "col": 0, "label": ""})
    return "/api/export/figure-page", _page(3, panels, stack=True)


def _grid() -> tuple[str, dict[str, Any]]:
    lay = _layers()
    panels = []
    for r, ch in enumerate((0, 1)):
        own = [lay[0], lay[2]] if r == 0 else []
        figure = _flat(
            y_keys=[ch],
            series_styles=[STYLES[ch]],
            overrides={"legend": {"show": True, "loc": "auto"}, **({"layers": own} if own else {})},
        )
        panels.append({"figure": figure, "row": r, "col": 0, "label": ""})
    return "/api/export/figure-page", _page(2, panels)


def _facets() -> tuple[str, dict[str, Any]]:
    panels = [
        {
            "label": str(k),
            "x": X,
            "series": [
                {"label": "Value", "y": [v + k for v in ALPHA], "style": {"width": 1.5}},
                {"label": "Run", "y": [float(k)] * 10, "style": {"width": 1.5}},
            ],
        }
        for k in (1, 2, 3)
    ]
    lay = [layer for layer in _layers((1, 1, 1)) if layer["kind"] == "image"]
    return "/api/export/figure", _flat(facets=panels, y_keys=[0, 1], overrides={"layers": lay})


VIEWS = {
    "single": lambda: ("/api/export/figure", _flat(overrides={"layers": _layers()})),
    "stack": _stack,
    "xbreak": lambda: (
        "/api/export/figure",
        _flat(
            overrides={
                "x_breaks": [[5.0, 6.0]],
                "layers": _layers(
                    (1, 0, 1), inset_at=(0.1, 0.05, 0.7, 0.3), image_at=(0.3, 0.05, 0.3, 0.1)
                ),
            }
        ),
    ),
    "ybreak": lambda: (
        "/api/export/figure",
        _flat(
            y_fmt={"mode": "auto", "digits": 2, "breaks": [[2.6, 3.6]]},
            overrides={"layers": _layers()},
        ),
    ),
    # long titles on three segments, and on a broken y (its note of the values in the gap):
    # no layers
    # the titles, the tick labels, the note and the legend alone
    "xbreak-long": lambda: (
        "/api/export/figure",
        _flat(
            title="A fairly long figure title for a journal page",
            x_label="Time since the start of the anneal (s)",
            y_label="Signal of the three channels (arb. units)",
            overrides={"x_breaks": [[2.0, 4.0], [5.0, 6.5]]},
        ),
    ),
    "ybreak-long": lambda: (
        "/api/export/figure",
        _flat(
            title="A fairly long figure title for a journal page",
            x_label="Time since the start of the anneal (s)",
            y_label="Signal of the three channels (arb. units)",
            y_fmt={"mode": "auto", "digits": 2, "breaks": [[2.6, 3.6]]},
        ),
    ),
    "facet": _facets,
    "grid": _grid,
}

captured: list[Any] = []
_save = mf.Figure.savefig


def _spy(self: Any, *a: Any, **k: Any) -> Any:
    captured.append(self)
    return _save(self, *a, **k)


@pytest.fixture(scope="module")
def client() -> TestClient:
    return TestClient(create_app(api_token="tok"), base_url="http://127.0.0.1:8000")


def _box(a: Any, r: Any) -> Any:
    return a.get_window_extent(r)


def _objects(fig: Any, r: Any) -> tuple[dict[str, Any], dict[str, Any]]:
    """(object boxes, text boxes) of the drawn figure, by name."""
    objects: dict[str, Any] = {}
    texts: dict[str, Any] = {}
    for i, ax in enumerate(fig.axes):
        if ax.get_label() == "<colorbar>":
            continue
        for kid in ax.get_children():
            if isinstance(kid, Table):
                objects[f"table@{i}"] = kid.get_window_extent(r)
        for j, ins in enumerate(ax.child_axes):
            objects[f"{'inset' if ins.lines else 'image'}@{i}.{j}"] = ins.get_tightbbox(r)
        lg = ax.get_legend()
        if lg is not None:
            objects[f"legend@{i}"] = lg.get_window_extent(r)
        for axis, lim in ((ax.xaxis, ax.get_xlim()), (ax.yaxis, ax.get_ylim())):
            lo, hi = min(lim), max(lim)
            for k, tick in enumerate(axis.get_major_ticks()):
                t = tick.label1
                if t.get_visible() and t.get_text() and lo - 1e-9 <= tick.get_loc() <= hi + 1e-9:
                    texts[f"tick{i}.{axis.axis_name}{k}:{t.get_text()}"] = t.get_window_extent(r)
        for name, t in (
            ("xlabel", ax.xaxis.label),
            ("ylabel", ax.yaxis.label),
            ("title", ax.title),
        ):
            if t.get_visible() and t.get_text():
                texts[f"{name}@{i}"] = t.get_window_extent(r)
    own = (fig._suptitle, fig._supxlabel, fig._supylabel)
    for k, t in enumerate(fig.texts):
        if t.get_visible() and t.get_text() and all(t is not o for o in own):
            texts[f"figtext{k}:{t.get_text()[:12]}"] = t.get_window_extent(r)
    for i, ax in enumerate(fig.axes):
        for k, t in enumerate(ax.texts):
            if t.get_visible() and t.get_text() and not getattr(t, "_qz_layer", False):
                texts[f"note{i}.{k}:{t.get_text()[:12]}"] = t.get_window_extent(r)
    for name, t in (
        ("suptitle", fig._suptitle),
        ("supxlabel", fig._supxlabel),
        ("supylabel", fig._supylabel),
    ):
        if t is not None and t.get_text():
            texts[name] = t.get_window_extent(r)
    return objects, texts


def _requested(body: dict[str, Any]) -> list[dict[str, Any]]:
    """The layers a request carries (a page's, panel by panel)."""
    if "panels" in body:
        return [
            la
            for p in body["panels"]
            for la in (p["figure"].get("overrides") or {}).get("layers", [])
        ]
    return list((body.get("overrides") or {}).get("layers", []))


def _crosses(p: Any, q: Any, box: Any) -> bool:
    """Whether the segment p-q passes through the box (Liang-Barsky clipping)."""
    t0, t1 = 0.0, 1.0
    dx, dy = q[0] - p[0], q[1] - p[1]
    for d, lo, hi, o in ((dx, box.x0, box.x1, p[0]), (dy, box.y0, box.y1, p[1])):
        if abs(d) < 1e-12:
            if o < lo or o > hi:
                return False
            continue
        a, b = (lo - o) / d, (hi - o) / d
        t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
        if t0 > t1:
            return False
    return True


def _bare_legend_text(fig: Any, r: Any) -> list[str]:
    """Legend names a curve runs through with no reading face behind them (a curve is no box)."""
    curves = []
    for ax in fig.axes:
        for line in ax.lines:
            xy = line.get_xydata()
            if line.get_visible() and len(xy) > 1 and line.get_linestyle() not in ("None", "none"):
                curves.append(ax.transData.transform(xy[np.isfinite(xy).all(axis=1)]))
    bad: list[str] = []
    for i, ax in enumerate(fig.axes):
        lg = ax.get_legend()
        if lg is None:
            continue
        face = lg.get_frame_on() and float(lg.get_frame().get_facecolor()[3]) >= 0.6
        if face:
            continue
        for t in lg.get_texts():
            box = t.get_window_extent(r)
            if any(_crosses(c[k], c[k + 1], box) for c in curves for k in range(len(c) - 1)):
                bad.append(f"a curve runs through the legend name {t.get_text()!r} of axes {i}")
    return bad


def _hit(a: Any, b: Any) -> bool:
    return min(a.x1, b.x1) - max(a.x0, b.x0) > 1 and min(a.y1, b.y1) - max(a.y0, b.y0) > 1


def _padding_ok(fig: Any, r: Any) -> list[str]:
    bad: list[str] = []
    for ax in fig.axes:
        for kid in ax.get_children():
            if not isinstance(kid, Table):
                continue
            for (i, j), cell in kid.get_celld().items():
                t, c = cell.get_text(), cell.get_window_extent(r)
                need = PAD_OF_FONT * t.get_fontsize() * fig.dpi / 72.0
                tb = t.get_window_extent(r)
                if tb.x0 - c.x0 < need or c.x1 - tb.x1 < need:
                    bad.append(
                        f"cell({i},{j}) {t.get_text()!r}: pads "
                        f"{tb.x0 - c.x0:.1f}/{c.x1 - tb.x1:.1f} < {need:.1f}px"
                    )
    return bad


@pytest.mark.parametrize("width", [3.5, 6.0])
@pytest.mark.parametrize("view", list(VIEWS))
def test_a_view_with_layers_collides_with_nothing(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    view: str,
    width: float,
) -> None:
    monkeypatch.setattr(mf.Figure, "savefig", _spy)
    captured.clear()
    path, body = VIEWS[view]()
    res = client.post(
        path,
        json={**body, "fmt": "png", "dpi": 130, "width_in": width, "height_in": width * 0.7},
        headers={"x-quantized-token": "tok"},
    )
    assert res.status_code == 200, res.text[:300]
    fig = captured[-1]
    fig.set_dpi(130)  # the dpi it was drawn at: small text is hinted per dpi
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    objects, texts = _objects(fig, r)
    page = fig.bbox
    problems: list[str] = []
    # every layer asked for is drawn (a view that leaves one out is not "colliding with nothing")
    asked = [la["kind"] for la in _requested(body)]
    drawn = sorted(
        k.split("@")[0] for k in objects if k.split("@")[0] in ("table", "inset", "image")
    )
    if sorted(asked) != drawn:
        problems.append(f"asked {sorted(asked)}, drawn {drawn}")
    named = {**objects, **texts}
    for name, box in named.items():
        if box.x0 < -1 or box.y0 < -1 or box.x1 > page.x1 + 1 or box.y1 > page.y1 + 1:
            problems.append(f"{name} leaves the page")
    for (a, ba), (b, bb) in itertools.combinations(named.items(), 2):
        if _hit(ba, bb):
            problems.append(f"{a} meets {b}")
    problems += _padding_ok(fig, r)
    problems += _bare_legend_text(fig, r)
    assert problems == []
