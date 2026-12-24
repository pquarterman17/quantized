"""The layout guess must not try date formats on cells that cannot be dates."""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pytest

from quantized.io import _delimited_layout as layout
from quantized.io._date_formats import DATE_FORMATS
from quantized.io.import_preview import guess_settings


def test_a_text_column_costs_no_strptime_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    class Counting(datetime):
        @classmethod
        def strptime(cls, value: str, fmt: str) -> Any:
            calls.append(value)
            return datetime.strptime(value, fmt)

    monkeypatch.setattr(layout, "datetime", Counting)
    rows = "\n".join(f"{i},{i * 0.5},run_{i}" for i in range(5000))
    assert guess_settings("t,y,name\n" + rows).data_start_line == 1
    assert calls == []


@pytest.mark.parametrize("fmt", DATE_FORMATS)
def test_every_fallback_format_still_parses(fmt: str) -> None:
    text = datetime(2026, 3, 4, 5, 6, 7).strftime(fmt)
    assert layout._datetime_epoch(text) is not None
