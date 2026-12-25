"""What the second-axis split keeps (F-1604): random layers, then the reviewer's cases.

Whatever a layer holds, after the split every curve is there exactly once with the caption, unlisted
state and legend box it had, every shape and the legend box sit at the same place in the frame, and
no note is told twice. Where that cannot be had the layer stays one and says so.
"""

from __future__ import annotations

import math
import random
import re
from typing import Any

import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project import import_manifest
from quantized.io.origin_project import opju_packed_fit_pages as packed
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles
from quantized.io.origin_project.opju_second_axis import split_second_axis
from quantized.io.origin_project.opju_second_axis_fields import same_scale

_FRAME = {"left": 0, "top": 0, "right": 100, "bottom": 100}
_CODE = re.compile(r"%\((\d+)\)")


def _layer(**extra: Any) -> dict[str, Any]:
    return {
        "name": "G", "layer": 1, "frame": _FRAME, "x_from": 0.0, "x_to": 1.0, "x_log": False,
        "y_from": -60.0, "y_to": 60.0, "y_step": 20.0, "y_log": False, "y_title": "V",
        "y2_title": "I", "legend_labels": [], "annotations": [], "curves": [],
        "second_y": {"from": -150.0, "to": 150.0, "step": 50.0, "log": False},
        **extra,
    }  # fmt: skip


def _random_layer(rng: random.Random) -> dict[str, Any]:
    n = rng.randint(1, 5)
    curves = [{"book": "B", "x": "A", "y": chr(66 + i)} for i in range(n)]
    for c in rng.sample(curves, rng.randint(1, n)):
        c["secondY"] = True
    log = rng.random() < 0.3
    scale = {"from": 1.0 if log else -3e-7, "to": 1000.0 if log else 5e-7, "step": 1.0, "log": log}
    if rng.random() < 0.5:
        scale["left"] = True
    fig = _layer(curves=curves, second_y=scale, n_curves=n)
    kind = rng.choice(["none", "full", "short"])
    if kind != "none":
        upto = n if kind == "full" else rng.randint(1, n)
        fig["legend_labels"] = [f"cap{i} %({i + 1})" for i in range(upto)]
    if rng.random() < 0.5:
        fig["legend_unlisted"] = sorted(rng.sample(range(n), rng.randint(1, n)))
    if n > 2 and rng.random() < 0.3:
        fig["legend_boxes"] = [
            {"plots": [0], "pos": {"x": 0.1, "y": 30.0}},
            {"plots": list(range(1, n)), "pos": {"x": 0.5, "y": -30.0}},
        ]
    if rng.random() < 0.6:
        fig["legend_pos"] = {"x": 0.2, "y": 40.0}
    for key in ("drawn_shapes", "data_marks", "region_shades"):
        if rng.random() < 0.3:
            fig[key] = [{"x1": 0.0, "x2": 1.0, "y1": rng.uniform(-50, 50), "y2": 10.0}]
    if rng.random() < 0.4:
        fig["annotation_marks"] = [{"text": "note", "x": 0.3, "y": 15.0}]
    if rng.random() < 0.3:
        fig["curve_sheet_omitted"] = [{"book": "B", "y": "Z", "reason": "x"}]
    if rng.random() < 0.2:
        fig["bar_marks_not_decoded"] = True
    return fig


def _at(fig: dict[str, Any], y: float) -> float:
    """``y`` of ``fig`` as a share of its frame's height."""
    a, b, v = fig["y_from"], fig["y_to"], y
    if fig["y_log"]:
        a, b, v = math.log10(a), math.log10(b), math.log10(v)
    return (v - a) / (b - a)


def _facts(fig: dict[str, Any], i: int) -> tuple[str | None, bool, int | None]:
    """A curve's caption (its own plot numbers spelled out), unlisted state and box."""
    curves = fig["curves"]
    labels = fig.get("legend_labels") or []
    caption = labels[i] if i < len(labels) else ""
    caption = _CODE.sub(lambda m: curves[int(m.group(1)) - 1]["y"], caption)
    boxes = fig.get("legend_boxes") or []
    box = next((n for n, b in enumerate(boxes) if i in b["plots"]), None)
    return caption, i in (fig.get("legend_unlisted") or []), box


def test_random_layers_keep_everything_or_stay_one() -> None:
    rng = random.Random(1604)
    split = kept = 0
    for _ in range(4000):
        before = _random_layer(rng)
        source = {**before, "curves": [dict(c) for c in before["curves"]]}
        out = split_second_axis([source])
        if out[0].get("second_y_unread"):
            kept += 1
            assert len(out) == 1
            assert {**out[0], "second_y": before["second_y"]} == {**before, "second_y_unread": True}
            continue
        split += 1
        after = {c["y"]: _facts(f, i) for f in out for i, c in enumerate(f["curves"])}
        assert sum(len(f["curves"]) for f in out) == len(before["curves"])
        for i, curve in enumerate(before["curves"]):
            assert after[curve["y"]] == _facts(before, i), (before, out)
        host = out[0]
        for key in ("drawn_shapes", "data_marks", "region_shades"):
            assert [f[key] for f in out if key in f] == ([host[key]] if key in before else [])
            for old, new in zip(before.get(key, []), host.get(key, []), strict=True):
                for end in ("y1", "y2"):
                    assert math.isclose(_at(host, new[end]), _at(before, old[end]), abs_tol=1e-9)
        if before.get("legend_pos"):
            where = _at(host, host["legend_pos"]["y"])
            assert math.isclose(where, _at(before, before["legend_pos"]["y"]), abs_tol=1e-9)
        assert all(not f.get("legend_pos") for f in out[1:])
        marks = [(f, m) for f in out for m in f.get("annotation_marks") or []]
        assert len(marks) == len(before.get("annotation_marks") or [])
        for f, mark in marks:
            assert math.isclose(_at(f, mark["y"]), _at(before, 15.0), abs_tol=1e-9)
        for key in ("curve_sheet_omitted", "bar_marks_not_decoded"):
            assert sum(key in f for f in out) == (key in before)
        assert sum(f["n_curves"] for f in out) == len(before["curves"])
    assert split > 1000 and kept > 200  # both arms really ran


def test_the_same_scale_is_decided_as_the_app_decides_it() -> None:
    assert not same_scale((0.0, 1e-7, False), (0.0, 5e-7, False))
    assert not same_scale((1e-12, 3e-12, False), (1e-12, 4e-12, False))
    assert not same_scale((1.0, 100.0, False), (1.0, 100.0, True))
    assert same_scale((0.0, 1.0, False), (0.0, 1.0000001, False))
    assert not same_scale((0.0, 1.0, False), (1.0, 0.0, False))
    assert same_scale((2.0, 2.0, False), (2.0, 2.0, False))


def test_a_log_second_scale_over_the_same_limits_splits() -> None:
    fig = _layer(
        y_from=1.0, y_to=100.0, curves=[{"y": "B"}, {"y": "C", "secondY": True}],
        second_y={"from": 1.0, "to": 100.0, "step": 1.0, "log": True},
    )  # fmt: skip
    assert [f["y_log"] for f in split_second_axis([fig])] == [False, True]


def _attached_pair(**extra: Any) -> dict[str, Any]:
    return _layer(**{"curves": [{"y": "B"}, {"y": "C", "secondY": True}], **extra})


def test_the_second_half_keeps_only_its_own_number_formats() -> None:
    fig = _attached_pair(tick_number_format={"x": "percent", "y": "percent"})
    first, second = split_second_axis([fig])
    assert first["tick_number_format"] == {"x": "percent", "y": "percent"}
    assert second["tick_number_format"] == {"x": "percent"}


_LINES = [{"axis": "x", "value": 0.5}, {"axis": "y", "value": 30.0, "color": "#FF0000"}]


@pytest.mark.parametrize("left", [False, True], ids=["second-right", "second-left"])
def test_reference_lines_stand_on_the_first_scale(left: bool) -> None:
    """Origin lists the second scale's own lines apart (``RefLines2``), F-1560: the layer's go
    with the first scale's half, whichever side it is on, and each is drawn once."""
    fig = _attached_pair(ref_lines=_LINES, ref_lines_not_drawn=["label"])
    fig["second_y"] = {**fig["second_y"], "left": left}
    halves = split_second_axis([fig])
    assert len(halves) == 2
    first, second = sorted(halves, key=lambda f: f["y_to"])
    assert first["ref_lines"] == _LINES
    assert "ref_lines" not in second
    assert [("ref_lines_not_drawn" in f) for f in (halves[0], halves[1])] == [True, False]


def test_the_lines_of_a_layer_on_its_second_scale_alone_stay_where_origin_draws_them() -> None:
    fig = _layer(curves=[{"y": "B", "secondY": True}], ref_lines=_LINES)
    (only,) = split_second_axis([fig])
    assert only["y_to"] == 150.0
    assert only["ref_lines"][0] == _LINES[0]
    assert only["ref_lines"][1] == {"axis": "y", "value": pytest.approx(75.0), "color": "#FF0000"}
    assert _LINES[1]["value"] == 30.0  # the decoded figure is not changed


def test_column_plots_on_the_second_scale_are_bars_of_their_own_half() -> None:
    """F-1803 bars beside lines: the group goes to the second scale whole, the line stays."""
    bars = [{"y": y, "plotType": "column", "barSide": True, "secondY": True} for y in "CD"]
    fig = _layer(curves=[{"y": "B"}, *bars], xy_column_bars=True, bar_marks_not_decoded=True)
    first, second = split_second_axis([fig])
    assert [c["y"] for c in first["curves"]] == ["B"]
    assert [(c["y"], c["plotType"], c["barSide"]) for c in second["curves"]] == [
        ("C", "column", True),
        ("D", "column", True),
    ]
    assert (second["y_from"], second["y_to"]) == (-150.0, 150.0)


def test_a_symbols_edge_thickness_does_not_keep_the_layer_whole() -> None:
    fig = _attached_pair()
    fig["curves"][0]["markerEdgeWidth"] = 1.5
    assert len(split_second_axis([fig])) == 2


def test_what_the_app_draws_from_the_whole_layer_keeps_it_whole() -> None:
    cases: list[dict[str, Any]] = [
        {"bar_layout": "stacked"},
        {"frame": None},
        {"a_field_nobody_knows": 1},
        {"curves": [{"y": "B", "barStack": True}, {"y": "C", "barStack": True, "secondY": True}]},
        {"curves": [{"y": "B", "fillBetween": {"offset": 1}}, {"y": "C", "secondY": True}]},
        {"curves": [{"y": "B"}, {"y": "B", "secondY": True}]},
        {"legend_labels": ["%(1) and %(2)", "%(2)"]},
    ]
    for extra in cases:
        (out,) = split_second_axis([_attached_pair(**extra)])
        assert out["second_y_unread"] is True, extra


def test_a_third_layer_on_the_frame_splits_only_as_a_multi_axis_page() -> None:
    other = {**_layer(curves=[{"y": "D"}], layer=2), "second_y": None}
    del other["second_y"]
    assert len(split_second_axis([_attached_pair(), dict(other)])) == 3
    noted = {**other, "annotation_marks": [{"text": "n", "x": 0.0, "y": 0.0}]}
    out = split_second_axis([_attached_pair(), noted])
    assert len(out) == 2 and out[0]["second_y_unread"] is True
    # two pages side by side share no frame: the pair is an ordinary doubled axis
    far = {**noted, "frame": {"left": 200, "top": 0, "right": 300, "bottom": 100}}
    assert len(split_second_axis([_attached_pair(), far])) == 3


def test_an_automatic_title_names_the_first_curve_on_its_own_axis() -> None:
    book = DataStruct.create(
        [1.0], [[1.0, 2.0]], labels=["Current", "Voltage"], units=["mA", "mV"],
        metadata={"origin_book": "Book1", "origin_column_names": ["B", "C"]},
    )  # fmt: skip
    curves = [{"book": "Book1", "y": "B", "secondY": True}, {"book": "Book1", "y": "C"}]
    fig = {"curves": curves, "y_title": "%(?Y)", "y2_title": "%(?Y)", "second_y": {"to": 1.0}}
    (out,) = apply_auto_titles([fig], [book])
    assert (out["y_title"], out["y2_title"]) == ("Voltage (mV)", "Current (mA)")


def test_an_empty_title_origin_did_not_hide_is_not_blanked() -> None:
    fig = _attached_pair(y_title="", y2_title="")
    assert not any(f.get("y_title_hidden") for f in split_second_axis([fig]))
    hidden = _attached_pair(y_title="", y2_title="", y2_title_hidden=True)
    first, second = split_second_axis([hidden])
    assert not first.get("y_title_hidden") and second["y_title_hidden"] is True


def test_the_split_comes_after_every_page_step(monkeypatch: pytest.MonkeyPatch) -> None:
    """A packed fit page is added by a rerun of the pipeline: it must see one layer, then split."""
    page = _attached_pair(name="FitLine1", x_from=0.0, curves=[
        {"book": "B", "x": "A", "y": "B"}, {"book": "B", "x": "A", "y": "C", "secondY": True},
    ])  # fmt: skip
    book = DataStruct.create(
        [1.0], [[1.0, 2.0]], labels=["b", "c"], units=["", ""],
        metadata={"origin_book": "B", "x_column_name": "A", "origin_column_names": ["B", "C"]},
    )  # fmt: skip
    monkeypatch.setattr(packed, "packed_fit_pages", lambda _raw: {"FitLine1"})
    monkeypatch.setattr(packed, "unpack_objects", lambda raw: raw)

    def pipeline(raw: bytes, *_a: object, **_k: object) -> tuple[list[dict[str, Any]], list[Any]]:
        return ([] if raw == b"stored" else [dict(page)]), []

    monkeypatch.setattr(import_manifest, "opju_figures", pipeline)
    monkeypatch.setattr(packed, "_draws", lambda _f, _c: True)
    raws = iter([b"stored"])
    monkeypatch.setattr(
        import_manifest, "add_packed_fit_pages",
        lambda figs, _raw, books, run: packed.add_packed_fit_pages(figs, next(raws), books, run),
    )  # fmt: skip
    figs, _manifest = import_manifest.origin_figures_and_fidelity(b"other", ".opju", [book])
    assert [(f["layer"], len(f["curves"])) for f in figs] == [(1, 1), (2, 1)]
