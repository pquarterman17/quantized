"""The looks of the violin, strip and paired plots on the export (plan item 53, S30-S32, S35-S37):
the shared wire fixture accepted by the route model, the inner lines' geometry pinned to the
canvas's, a plot nobody touched byte-identical, and what each look changes in the figure."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc import figure_statplots as fs  # noqa: E402
from quantized.calc.figure_violin_look import inner_lines, width_at  # noqa: E402
from quantized.routes.export_statplots_box import BoxLayoutFields  # noqa: E402

WIRE = Path(__file__).parent / "fixtures" / "wire"
FIX = json.loads((WIRE / "stat_mode_look.json").read_text(encoding="utf-8"))
INNER = json.loads((WIRE / "violin_inner.json").read_text(encoding="utf-8"))
URL = "/api/export/statplot-figure"
MARKS = {"points": "none", "jitter_width": 0.7, "summary": "none", "error_bars": "ci95"}


def _groups() -> list[list[float]]:
    rng = np.random.default_rng(3)
    return [list(rng.normal(5 + 4 * i, 1.5, 40)) for i in range(2)]


def _render(kind: str, monkeypatch: pytest.MonkeyPatch, **kw: Any) -> tuple[bytes, Any]:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    png = fs.render_statplot_figure(
        kind, _groups(), labels=["A", "B"], fmt="png", marks=MARKS, **kw
    )
    return png, seen["fig"].axes[0]


def _layout(**kw: Any) -> dict[str, Any]:
    return {
        "looks": [],
        "curves": [],
        "connect": None,
        "span": None,
        "violins": [],
        "strips": [],
        "bandwidth": None,
        **kw,
    }


def test_the_fixture_wire_is_accepted_by_the_route_model() -> None:
    BoxLayoutFields(violins=FIX["violin"]["wire"], strips=FIX["strip"]["wire"])


@pytest.mark.parametrize(
    "bad", [{"inner": "stripes"}, {"fill": "red"}, {"width": 0.0}, {"edge_width": 99}]
)
def test_a_wrong_violin_look_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        BoxLayoutFields(violins=[{**FIX["violin"]["wire"][0], **bad}])


def test_the_inner_lines_are_the_canvas_lines() -> None:
    values = [p[0] for p in INNER["profile"]]
    widths = [p[1] for p in INNER["profile"]]
    for c in INNER["cases"]:
        assert width_at(values, widths, c["value"]) == pytest.approx(c["half"], abs=1e-9)
    for c in INNER["inner"]:
        got = inner_lines(c["kind"], c["q"], values, widths)
        assert [(g["value"], g["dashed"]) for g in got] == [
            (w["value"], w["dashed"]) for w in c["lines"]
        ]
        for g, w in zip(got, c["lines"], strict=True):
            assert g["half"] == pytest.approx(w["half"], abs=1e-9)


def test_an_untouched_violin_is_byte_identical(monkeypatch: pytest.MonkeyPatch) -> None:
    plain, _ = _render("violin", monkeypatch)
    for layout in (None, _layout(), {"looks": []}):
        again, _ = _render("violin", monkeypatch, box_layout=layout)
        assert again == plain


def _wire(**kw: Any) -> dict[str, Any]:
    return {**FIX["violin"]["wire"][0], **kw}


def test_a_look_restyles_that_violin_only_and_draws_its_inner_marks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, ax = _render("violin", monkeypatch, box_layout=_layout(violins=[_wire(), None]))
    bodies = [c for c in ax.collections if hasattr(c, "get_facecolor")][:2]
    assert tuple(bodies[0].get_facecolor()[0][:3]) == pytest.approx((1.0, 0.0, 0.0))
    assert bodies[0].get_facecolor()[0][3] == pytest.approx(0.5)
    assert tuple(bodies[1].get_facecolor()[0][:3]) != pytest.approx((1.0, 0.0, 0.0))
    gids = [ln.get_gid() for ln in ax.lines]
    assert (
        gids.count("violin-quartiles") == 1 and gids.count("violin-median") == 1
    )  # the plain one only
    dashed = [
        ln
        for ln in ax.lines
        if ln.get_gid() is None and ln.get_linewidth() == 1.5 and ln.get_linestyle() != "None"
    ]
    assert len(dashed) == 3  # median + two quartiles of the looked violin, at the look's width
    assert any(ln.get_marker() == "s" and ln.get_markersize() == 9 for ln in ax.lines)  # the mean


def test_the_inner_box_takes_the_looks_colour_and_width(monkeypatch: pytest.MonkeyPatch) -> None:
    look = _wire(inner="box", inner_color="#0000ff", inner_width=5.0, mean=None)
    _, ax = _render("violin", monkeypatch, box_layout=_layout(violins=[look, look]))
    bars = [ln for ln in ax.lines if ln.get_gid() == "violin-quartiles"]
    assert len(bars) == 2 and all(ln.get_linewidth() == 5.0 for ln in bars)
    assert matplotlib.colors.to_hex(bars[0].get_color()) == "#0000ff"


def test_none_draws_nothing_inside(monkeypatch: pytest.MonkeyPatch) -> None:
    look = _wire(inner="none", mean=None)
    _, ax = _render("violin", monkeypatch, box_layout=_layout(violins=[look, look]))
    assert not [ln for ln in ax.lines if ln.get_gid() in ("violin-quartiles", "violin-median")]


def test_the_width_and_the_kernel_reach_the_body(monkeypatch: pytest.MonkeyPatch) -> None:
    def half(layout: Any) -> float:
        _, ax = _render("violin", monkeypatch, box_layout=layout)
        body = ax.collections[0]
        v = body.get_paths()[0].vertices
        return float(np.max(v[:, 0]) - np.min(v[:, 0])) / 2

    base = half(None)
    assert half(_layout(violins=[_wire(width=0.3, inner="none"), None])) == pytest.approx(
        0.15, abs=1e-6
    )
    assert base == pytest.approx(0.3, abs=1e-6)


def test_the_kernel_changes_the_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    def outline(bw: Any) -> np.ndarray:
        _, ax = _render("violin", monkeypatch, box_layout=_layout(bandwidth=bw) if bw else None)
        return np.asarray(ax.collections[0].get_paths()[0].vertices)

    scott, narrow = outline(None), outline(0.05)
    assert scott.shape == narrow.shape
    assert not np.allclose(scott[:, 0], narrow[:, 0])


def test_a_strip_group_with_a_points_look(monkeypatch: pytest.MonkeyPatch) -> None:
    marks = {**MARKS, "points": "all"}
    plain_png, _ = _render("strip", monkeypatch, box_layout=None)
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes
    monkeypatch.setattr(
        fs, "savefig_bytes", lambda fig, *a, **k: seen.setdefault("fig", fig) and real(fig, *a, **k)
    )
    layout = _layout(strips=[None, FIX["strip"]["wire"][1]])
    png = fs.render_statplot_figure(
        "strip", _groups(), labels=["A", "B"], fmt="png", marks=marks, box_layout=layout
    )
    ax = seen["fig"].axes[0]
    line = next(ln for ln in ax.lines if ln.get_marker() == "s" and ln.get_markersize() == 6)
    assert line.get_alpha() == pytest.approx(0.8)
    assert len(line.get_xdata()) == 40
    assert png != plain_png


def test_an_untouched_strip_is_byte_identical(monkeypatch: pytest.MonkeyPatch) -> None:
    a, _ = _render("strip", monkeypatch)
    b, _ = _render("strip", monkeypatch, box_layout=_layout())
    assert a == b


def _paired(monkeypatch: pytest.MonkeyPatch, **opts: Any) -> Any:
    import matplotlib.pyplot as plt

    from quantized.calc.figure_dist3 import draw_dist3_panel

    fig, ax = plt.subplots()
    draw_dist3_panel(
        ax,
        "paired",
        [[1, 2, 3, 4], [2, 1, 4, 3]],
        ["b", "a"],
        dict({"ci": False, "direction": True}, **opts),
        None,
        1.0,
    )
    return ax


def test_the_paired_lines_on_off_width_and_colours(monkeypatch: pytest.MonkeyPatch) -> None:
    on = _paired(monkeypatch, direction_colors=["#111111", "#222222", "#333333"], line_width=2.5)
    cols = {
        c.get_gid(): c for c in on.collections if (c.get_gid() or "").startswith("paired-lines")
    }
    assert set(cols) == {"paired-lines-up", "paired-lines-down", "paired-lines-same"}
    assert cols["paired-lines-up"].get_linewidths()[0] == 2.5
    assert matplotlib.colors.to_hex(cols["paired-lines-up"].get_edgecolor()[0]) == "#111111"
    off = _paired(monkeypatch, lines=False)
    assert not [c for c in off.collections if (c.get_gid() or "").startswith("paired-lines")]
    assert off.get_legend() is None  # no lines, nothing to explain
    default = _paired(monkeypatch)
    assert [
        c.get_linewidths()[0]
        for c in default.collections
        if (c.get_gid() or "").startswith("paired-lines")
    ][0] == 1.2


def test_the_route_refuses_a_wrong_strip_and_a_wrong_bandwidth() -> None:
    client = TestClient(create_app())
    body = {"kind": "violin", "data": _groups(), "labels": ["A", "B"], "fmt": "png", "marks": None}
    ok = client.post(URL, json={**body, "box_layout": {"looks": [], "bandwidth": 0.3}})
    assert ok.status_code == 200, ok.text
    assert (
        client.post(URL, json={**body, "box_layout": {"looks": [], "bandwidth": -1}}).status_code
        == 422
    )
    assert (
        client.post(
            URL, json={**body, "box_layout": {"looks": [], "bandwidth": "bogus"}}
        ).status_code
        == 422
    )
    bad_strip = {"looks": [], "strips": [{**FIX["strip"]["wire"][1], "shape": "blob"}]}
    assert (
        client.post(URL, json={**body, "kind": "strip", "box_layout": bad_strip}).status_code == 422
    )


def test_the_paired_route_takes_lines_and_a_width() -> None:
    client = TestClient(create_app())
    body = {
        "kind": "paired",
        "data": [[1, 2, 3, 4], [2, 1, 4, 3]],
        "labels": ["b", "a"],
        "fmt": "png",
    }
    for opts, code in (
        ({"lines": False}, 200),
        ({"line_width": 2.0, "direction": True}, 200),
        ({"line_width": 0}, 422),
        ({"line_width": 50}, 422),
    ):
        r = client.post(URL, json={**body, "dist3": {"type": "paired", **opts}})
        assert r.status_code == code, (opts, r.text)
