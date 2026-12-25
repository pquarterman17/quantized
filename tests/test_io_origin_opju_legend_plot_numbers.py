"""Legend plot numbers count every plot of a layer, a column plotted twice too (F-1561)."""

from __future__ import annotations

import re

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_curve_sheets import plots_gone, without_captions

B, D, E = ("Book2", "B", ""), ("Book2", "D", ""), ("Book2", "E", "")


def test_a_repeated_plot_takes_its_own_number_out_of_the_caption_list() -> None:
    # four plots, the third the second column again: three curves, the last one is plot 4
    plots = [B, D, D, E]
    assert plots_gone(set(), plots) == {2}
    labels = ["EQE", "%(2)", "IQE", "Reflectance"]
    assert without_captions(labels, plots_gone(set(), plots)) == ["EQE", "%(2)", "Reflectance"]


def test_an_omitted_curve_behind_a_repeat_is_cut_at_its_plot_number() -> None:
    w, z, ak, x, aa, ac, aj = (("B", c, "") for c in ("W", "Z", "AK", "X", "AA", "AC", "AJ"))
    plots = [w, z, ak, x, aa, x, ac, aj]  # eight plots, seven curves: X is plots 4 and 6
    omitted = {0, 1, 3, 5}  # curve indices: W, Z, X and AC are left out
    assert plots_gone(omitted, plots) == {0, 1, 3, 5, 6}
    labels = [f"plot {n}" for n in range(1, 9)]
    assert without_captions(labels, plots_gone(omitted, plots)) == ["plot 3", "plot 5", "plot 8"]


def test_a_reference_to_a_plot_behind_a_repeat_follows_it() -> None:
    labels = ["%(1)", "%(2)", "%(3)", "%(4)"]
    assert without_captions(labels, plots_gone(set(), [B, D, D, E])) == ["%(1)", "%(2)", "%(3)"]


def test_without_a_plot_list_the_curve_indices_stand() -> None:
    assert plots_gone({1, 4}, []) == {1, 4}
    assert plots_gone(set(), []) == set()
    assert plots_gone(set(), [B, D, E]) == set()
    assert plots_gone({7}, [B, D]) == {7}  # an index past the list is kept as given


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

    def spy(omitted: set[int], plots: list[tuple[str, str, str]]) -> set[int]:
        seen.append(list(plots))
        return plots_gone(omitted, plots)

    monkeypatch.setattr(figures_opju, "plots_gone", spy)
    monkeypatch.setattr(figures_opju, "opju_layer_hidden", lambda *_: False)  # one call a figure
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    assert len(seen) == len(figs)
    checked = 0
    for fig, plots in zip(figs, seen, strict=True):
        labels, curves = fig.get("legend_labels") or [], fig.get("curves") or []
        if len(set(plots)) == len(plots) or not labels or fig.get("curve_sheet_omitted"):
            continue
        assert len(labels) == len(curves), (fig["name"], fig["layer"])
        numbers = [int(n) for text in labels for n in re.findall(r"%\((\d+)", text)]
        assert all(1 <= n <= len(curves) for n in numbers), (fig["name"], labels)
        checked += 1
    assert checked >= 2
