"""A legend with nothing to list is not drawn (matplotlib draws an empty little box for it)."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure import render_figure

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402


@pytest.mark.parametrize("loc", ["auto", "upper right"])
@pytest.mark.parametrize(("name", "drawn"), [("", False), ("Moment", True)])
def test_an_unnamed_curve_has_no_empty_legend_box(loc: str, name: str, drawn: bool) -> None:
    show: dict[str, Any] = {"legend": {"show": True, "loc": loc}}
    with to.capture() as caps:
        assert render_figure([1, 2, 3], [(name, [1, 3, 2])], fmt="png", overrides=show)
    assert (caps[-1][0].axes[0].get_legend() is not None) is drawn
