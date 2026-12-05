"""The group table under a category axis on the statistics export request (plan item 53, S57).

The stage builds the strings once (``frontend/src/lib/axisTable.ts``) and posts them, so the figure
prints the numbers the canvas does; ``calc/figure_axis_table`` draws them.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class AxisTableRow(BaseModel):
    label: str = Field(max_length=8)
    cells: list[str] = Field(max_length=400)


class AxisTableWire(BaseModel):
    rows: list[AxisTableRow] = Field(min_length=1, max_length=5)

    def wire(self) -> dict[str, object]:
        return {"rows": [{"label": r.label, "cells": r.cells} for r in self.rows]}


def axis_style_dict(style: Any | None) -> dict[str, Any] | None:
    """A ``CategoryAxisStyle`` as the keyword arguments of ``style_category_axis``: its fields, with
    the table as plain rows (``None`` without one)."""
    if style is None:
        return None
    out: dict[str, Any] = style.model_dump()
    out["table"] = style.table.wire() if style.table else None
    return out
