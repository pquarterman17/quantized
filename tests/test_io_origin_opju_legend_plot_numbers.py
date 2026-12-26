"""Legend plot numbers count every plot of a layer, a column plotted twice too (F-1561)."""

from __future__ import annotations

import re

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_curve_sheets import without_captions
from quantized.io.origin_project.opju_plot_numbers import (
    Key,
    curve_numbers,
    number_plots,
    settle,
    spare,
)
from quantized.io.origin_project.opju_second_axis_fields import _follow_curves

B, D, E = ("Book2", "B", ""), ("Book2", "D", ""), ("Book2", "E", "")
_NO_MATCH = re.match(b"", b"")


def plots_gone(omitted: set[int], plots: list[tuple[str, str, str]]) -> set[int]:
    notes = [(i, {}) for i in omitted]
    return number_plots(plots, notes, [], []).gone


def test_a_repeated_plot_takes_its_own_number_out_of_the_caption_list() -> None:
    # four plots, the third the second column again: three curves, the last one is plot 4
    plots = [B, D, D, E]
    assert plots_gone(set(), plots) == {2}
    labels = ["EQE", "%(2)", "IQE", "Reflectance"]
    assert number_plots(plots, [], labels, []).labels == ["EQE", "%(2)", "Reflectance"]


def test_an_omitted_curve_behind_a_repeat_is_cut_at_its_plot_number() -> None:
    w, z, ak, x, aa, ac, aj = (("B", c, "") for c in ("W", "Z", "AK", "X", "AA", "AC", "AJ"))
    plots = [w, z, ak, x, aa, x, ac, aj]  # eight plots, seven curves: X is plots 4 and 6
    omitted = {0, 1, 3, 5}  # curve indices: W, Z, X and AC are left out
    assert plots_gone(omitted, plots) == {0, 1, 3, 5, 6}
    labels = [f"plot {n}" for n in range(1, 9)]
    got = number_plots(plots, [(i, {}) for i in omitted], labels, [])
    assert got.labels == ["plot 3", "plot 5", "plot 8"]
    assert got.by_curve == [f"plot {n}" for n in (1, 2, 3, 4, 5, 7, 8)]


def _hidden_twin() -> list[tuple[str, str, str]]:
    """``Figure2-c`` ``Graph2``: column D hidden as plot 2 (a token the reader passes by) and
    drawn as plot 3."""
    d = ("Book2", "D", "Book2")
    b, e = ("Book2", "B", "Book2"), ("Book2", "E", "Book2")
    return [Key(b, 9), Key(d, 11, hidden=True, spare=True), Key(d, 11), Key(e, 12)]


def test_a_hidden_plot_of_a_drawn_column_keeps_its_number_and_gets_a_note() -> None:
    curves = [{"book": "Book2", "x": "A", "y": c} for c in "BDE"]
    got = number_plots(_hidden_twin(), [], ["EQE", "%(2)", "IQE", "Reflectance"], curves)
    assert got.labels == ["EQE", "IQE", "Reflectance"] and got.gone == {1} and not got.fields
    (note,) = got.notes
    assert (note["y"], note["x"], note["reason"]) == ("D", "A", "hidden_in_origin")


@pytest.mark.parametrize(
    ("omitted", "kept"), [(0, ["two", "three"]), (1, ["one", "three"]), (2, ["one", "two"])]
)
def test_a_plot_left_out_first_in_the_middle_or_last_takes_its_own_caption(
    omitted: int, kept: list[str]
) -> None:
    plots = [B, D, E]
    got = number_plots(plots, [(omitted, {})], ["one", "two", "three"], [])
    assert got.labels == kept


def test_a_plot_the_legend_does_not_list_keeps_its_empty_caption() -> None:
    got = number_plots(_hidden_twin(), [], ["one", "", "", "four"], [])
    assert got.labels == ["one", "", "four"]


def test_the_captions_follow_their_curves_through_a_split_over_two_y_scales() -> None:
    curves = [{"book": "Book2", "y": "B"}, {"book": "Book2", "y": "D", "secondY": True},
              {"book": "Book2", "y": "E"}]  # fmt: skip
    num = number_plots(_hidden_twin(), [], ["EQE", "%(2)", "IQE", "Reflectance"], curves)
    fig = {"curves": curves, "legend_labels": num.labels}
    for keep, want in (([0, 2], ["EQE", "Reflectance"]), ([1], ["IQE"])):
        half = {**fig, "curves": [curves[i] for i in keep]}
        _follow_curves(half, fig, keep, keep[0] == 0)
        assert half["legend_labels"] == want


def test_a_shown_copy_is_preferred_to_the_hidden_one_and_the_read_one_to_the_spare() -> None:
    d = ("Book2", "D", "")
    assert curve_numbers([Key(d, hidden=True), Key(d)]) == [1]
    assert curve_numbers([Key(d, spare=True), Key(d)]) == [1]
    assert curve_numbers([None, Key(d)]) == [1]  # a plot whose column is unread has a number


def test_entries_past_the_last_plot_are_stale_and_ignored() -> None:
    got = number_plots([B, D], [], ["a", "b", "c"], [])
    assert got.labels == ["a", "b", "c"] and not got.fields


@pytest.mark.parametrize(
    ("labels", "kept", "unmatched"),
    [
        (["one", "two"], ["one", "two"], False),  # the legend counts it out: not a plot
        (["f", "one", "two"], ["one", "two"], False),  # it counts it in: a function plot
        (["one"], [], True),  # neither: the numbers are not known
    ],
)
def test_an_odd_token_before_the_first_plot_is_counted_by_the_legend(
    labels: list[str], kept: list[str], unmatched: bool
) -> None:
    plots: list[object] = []
    spare(plots, b"", _NO_MATCH, 1312, False, False)
    plots += [Key(B, 1), Key(D, 2)]
    settle(plots)
    got = number_plots(plots, [], labels, [])
    assert got.labels == kept and bool(got.fields.get("legend_unmatched")) is unmatched


def test_a_legend_that_names_only_plots_not_drawn_lists_no_curve() -> None:
    """``SOP_meas`` ``Graph70``: the one entry is a function plot after the data plots."""
    got = number_plots([B, D, None], [], ["", "", "±10%"], [])
    assert got.fields == {"legend_unlisted": [0, 1]}


def test_a_reference_to_a_plot_behind_a_repeat_follows_it() -> None:
    labels = ["%(1)", "%(2)", "%(3)", "%(4)"]
    got = number_plots([B, D, D, E], [], labels, [])
    assert got.labels == ["%(1)", "%(2)", "%(3)"]
    assert number_plots([B, D, D], [], ["%(3)", "x"], []).labels[0] == "%(2)"


def test_without_a_plot_list_the_curve_indices_stand() -> None:
    assert plots_gone({1, 4}, []) == {1, 4}
    assert plots_gone(set(), []) == set()
    assert plots_gone(set(), [B, D, E]) == set()
    assert number_plots([], [(0, {})], ["a", "b"], []).labels == without_captions(["a", "b"], {0})


@pytest.mark.realdata
def test_realdata_the_captions_of_figure2c_skip_the_hidden_plot() -> None:
    """Origin's legend: EQE (plot 1), IQE (plot 3, column D), Reflectance (plot 4, column E)."""
    path = origin_corpus_dir() / "public" / _FIG2C
    if not has_project(path):
        pytest.skip("corpus absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    (fig,) = [f for f in figs if f["name"] == "Graph2"]
    assert [c["y"] for c in fig["curves"]] == ["B", "D", "E"]
    assert fig["legend_labels"] == ["EQE", "IQE", "Reflectance"]
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["hidden_in_origin"]


_FIG2C = "ODTUGUNAM_Mixed-SnPb-Perovskite-Simulation/Exported J-Vs/Figure2-c.opju"
_EPOXY = "Swicano_Origin_scripts/Temperature Profile analysis/2x glass Epoxy 160mW.opju"


@pytest.mark.realdata
def test_realdata_a_layer_that_plots_a_column_twice_keeps_one_caption_per_curve(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every layer of the project whose plot list repeats a column: the caption list is as long
    as the curve list and no caption names a plot number past it (the repeat's own caption used
    to stay, so the last curve read ``%(4,@LG)`` on a layer of three curves)."""
    path = origin_corpus_dir() / "public" / _EPOXY
    if not has_project(path):
        pytest.skip("corpus absent")
    seen: list[list[tuple[str, str, str]]] = []

    def spy(plots: list, *args: object):  # type: ignore[no-untyped-def]
        seen.append(list(plots))
        return number_plots(plots, *args)  # type: ignore[arg-type]

    monkeypatch.setattr(figures_opju, "number_plots", spy)
    monkeypatch.setattr(figures_opju, "opju_layer_hidden", lambda *_: False)  # one call a figure
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    assert len(seen) == len(figs)
    checked = 0
    for fig, plots in zip(figs, seen, strict=True):
        labels, curves = fig.get("legend_labels") or [], fig.get("curves") or []
        # a key is (book, Y, sheet), plus the X where a column is plotted against two (F-1664)
        repeated = len({p[:3] for p in plots}) < len(plots)
        if not repeated or not labels or fig.get("curve_sheet_omitted"):
            continue
        assert len(labels) == len(curves), (fig["name"], fig["layer"])
        numbers = [int(n) for text in labels for n in re.findall(r"%\((\d+)", text)]
        assert all(1 <= n <= len(curves) for n in numbers), (fig["name"], labels)
        checked += 1
    assert checked >= 2
