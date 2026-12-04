"""A designated X column of mostly text and a few numbers is a text (category) X (F-712).

Origin's saved picture of a bandwidth figure prints the categories "0-200" .. "800-1000" and a last
cell 1000 under six positions and draws every curve; the reader used to take the column as a numeric X
that is NaN in every text row, so nothing was drawn.
"""

from __future__ import annotations

import numpy as np

from quantized.io.origin_project.opj_books import _build_book
from quantized.io.origin_project.opj_mixed_x import merge_mixed_text_x
from quantized.io.origin_project.windows import BookMeta, ColumnMeta

NAN = float("nan")


def _meta() -> dict[str, BookMeta]:
    cols = {"A": ColumnMeta("A", "X"), "B": ColumnMeta("B", "Y")}
    return {"Book1": BookMeta("Book1", "Book1", columns=cols)}  # type: ignore[call-arg]


def _x(*cells: object) -> tuple[list[tuple[str, np.ndarray]], list[tuple[str, list[str]]]]:
    nums = np.array([c if isinstance(c, float) else NAN for c in cells])
    text = [c if isinstance(c, str) else "" for c in cells]
    y = np.arange(1, len(cells) + 1, dtype=float)
    return [("A", nums), ("B", y)], [("A", text)]


def test_the_numeric_cell_joins_the_text_and_the_column_leaves_the_channels() -> None:
    cols, text = _x("a", "b", "c", 1000.0)
    out_cols, out_text = merge_mixed_text_x(cols, text, "A")
    assert [c for c, _ in out_cols] == ["B"]
    assert out_text == [("A", ["a", "b", "c", "1000"])]


def test_a_numeric_x_with_a_stray_text_cell_is_untouched() -> None:
    cols, text = _x(1.0, 2.0, 3.0, "n/a")
    assert merge_mixed_text_x(cols, text, "A") == (cols, text) or (
        merge_mixed_text_x(cols, text, "A")[0] is cols
    )
    out_cols, out_text = merge_mixed_text_x(cols, text, "A")
    assert out_cols is cols and out_text is text


def test_only_the_designated_x_is_read_this_way() -> None:
    cols, text = _x("a", "b", "c", 1000.0)
    out_cols, out_text = merge_mixed_text_x(cols, text, "B")  # B is no text column
    assert out_cols is cols and out_text is text
    out_cols, out_text = merge_mixed_text_x(cols, text, None)
    assert out_cols is cols and out_text is text


def test_the_book_is_a_category_axis_with_every_label() -> None:
    cols, text = _x("0-200", "200-400", "400-600", 1000.0)
    ds = _build_book("Book1", cols, _meta(), [], source_format="origin_opju", text_cols=text)
    assert ds.time.tolist() == [1.0, 2.0, 3.0, 4.0]
    assert ds.metadata["x_category_labels"] == ["0-200", "200-400", "400-600", "1000"]
    assert ds.values[:, 0].tolist() == [1.0, 2.0, 3.0, 4.0]
    assert ds.metadata["x_column_recovered"] is False
