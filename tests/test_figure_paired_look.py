"""The paired export of an imported dots-plus-a-line-per-row page (F-1236, ``figure_paired_look``).

Markers in each column's own shape and colour, the page's line, a framed key and no X tick labels;
sizes are shares of the axes' width turned into points once the layout is final. A request without
the look draws what it always drew.
"""

from __future__ import annotations

import matplotlib
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc import figure_dist3 as fd  # noqa: E402
from quantized.routes.export_statplots_dist3 import PairedOptions  # noqa: E402

DATA = [[0.17, 0.11, 0.09], [0.09, 0.07, 0.05], [0.10, 0.08, 0.02]]
LOOK = {
    "marks": [
        {"shape": "square", "rel": 0.015, "color": "#515151"},
        {"shape": "circle", "rel": 0.02, "color": "#f14040"},
        {"shape": "triangle", "rel": 0.015, "color": "#1a6fdf"},
    ],
    "line": {"color": "#000000", "rel": 0.002},
    "key": ["C", "D", "E"],
    "no_x_labels": True,
}


def _figure(monkeypatch: pytest.MonkeyPatch, look: dict | None, *, legend: bool = True):
    seen: dict = {}
    real = fd.savefig_bytes

    def spy(fig, *a, **k):  # type: ignore[no-untyped-def]
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fd, "savefig_bytes", spy)
    opts = {"type": "paired", "legend": legend, **({"pair_look": look} if look else {})}
    fd.render_dist3_figure(
        "paired", DATA, ["C", "D", "E"], PairedOptions.model_validate(opts).model_dump(),
        fmt="png", style="default", title="", x_label="", y_label="Y", dpi=100, width_in=6.0,
        height_in=4.0, colors=None, svg_text_as_paths=False,
    )  # fmt: skip
    return seen["fig"], seen["fig"].axes[0]


def test_each_column_is_drawn_in_its_own_shape_colour_and_size(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig, ax = _figure(monkeypatch, LOOK)
    cols = sorted(
        (c for c in ax.collections if (c.get_gid() or "").startswith("paired-col-")),
        key=lambda c: c.get_gid(),
    )
    assert [matplotlib.colors.to_hex(c.get_facecolor()[0]) for c in cols] == [
        "#515151",
        "#f14040",
        "#1a6fdf",
    ]
    width_pt = fig.get_size_inches()[0] * 72 * ax.get_position().width
    for c, m in zip(cols, LOOK["marks"], strict=True):
        assert c.get_sizes()[0] == pytest.approx((m["rel"] * width_pt) ** 2)
    assert (
        len({tuple(map(tuple, c.get_paths()[0].vertices.round(3))) for c in cols}) == 3
    )  # three shapes


def test_the_line_is_the_pages_colour_and_a_share_of_the_plot_width(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig, ax = _figure(monkeypatch, LOOK)
    (lines,) = [c for c in ax.collections if c.get_gid() == "paired-lines"]
    assert matplotlib.colors.to_hex(lines.get_edgecolor()[0]) == "#000000"
    assert lines.get_alpha() == 1.0
    width_pt = fig.get_size_inches()[0] * 72 * ax.get_position().width
    assert lines.get_linewidths()[0] == pytest.approx(0.002 * width_pt)


def test_the_key_is_framed_names_each_column_and_follows_the_legend_switch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, ax = _figure(monkeypatch, LOOK)
    leg = ax.get_legend()
    assert [t.get_text() for t in leg.get_texts()] == ["C", "D", "E"]
    assert leg.get_frame().get_edgecolor()[:3] == (0.0, 0.0, 0.0)
    _, off = _figure(monkeypatch, LOOK, legend=False)
    assert off.get_legend() is None


def test_the_x_axis_draws_no_labels_or_ticks(monkeypatch: pytest.MonkeyPatch) -> None:
    _, ax = _figure(monkeypatch, LOOK)
    params = ax.xaxis.get_tick_params()
    assert params["labelbottom"] is False and params["bottom"] is False


def test_a_request_without_the_look_is_the_plot_as_before(monkeypatch: pytest.MonkeyPatch) -> None:
    _, ax = _figure(monkeypatch, None)
    assert ax.get_legend() is None
    assert ax.xaxis.get_tick_params()["labelbottom"] is True
    gids = {c.get_gid() for c in ax.collections}
    assert {"paired-lines", "paired-col-0", "paired-col-1", "paired-col-2"} <= gids
    cols = [c for c in ax.collections if (c.get_gid() or "").startswith("paired-col-")]
    assert {c.get_sizes()[0] for c in cols} == {fd.PAIRED_POINT_AREA}  # the size it always had


@pytest.mark.parametrize(
    "bad",
    [
        {"marks": [LOOK["marks"][0]]},  # one marker is no pair
        {"marks": [{**LOOK["marks"][0], "shape": "hexagon"}, LOOK["marks"][1]]},
        {"marks": [{**LOOK["marks"][0], "rel": 3.0}, LOOK["marks"][1]]},
        {**LOOK, "key": ["C"]},  # a name per marker
    ],
)
def test_the_request_refuses_a_malformed_look(bad: dict) -> None:
    body = {
        "kind": "paired", "data": DATA, "labels": ["C", "D", "E"], "fmt": "png",
        "dist3": {"type": "paired", "pair_look": bad},
    }  # fmt: skip
    r = TestClient(create_app()).post("/api/export/statplot-figure", json=body)
    assert r.status_code == 422
