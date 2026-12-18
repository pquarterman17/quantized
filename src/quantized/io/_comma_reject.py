"""Fail-closed refusal of comma-written numbers under a non-comma delimiter
(split out of `_delimited_layout`, which sits at the module-size ceiling)."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

from quantized.io._delimiter_vote import _COMMA_NUMBER_RE


def reject_comma_numbers(
    file_name: str,
    col_headers: Sequence[str],
    matrix: np.ndarray,
    data_tokens: Sequence[Sequence[str]],
) -> None:
    """Fail closed on a column of comma-written numbers (non-comma delimiter).

    ``float()`` rejects ``"1,5"``, so such a column used to read as TEXT and
    came back as categorical level codes 0, 1, 2, ... -- every measurement
    silently replaced by its first-appearance rank. Whether ``"1,500"`` means
    1.5 or 1500 depends on the exporting locale, which the file does not
    record, so this refuses rather than guesses. Only columns that are not
    already numeric are inspected, and only when EVERY non-blank cell has
    the comma-number shape (bar a leading header cell), so a real text
    column is never refused.
    """
    n_rows = max(matrix.shape[0], 1)
    for c, header in enumerate(col_headers):
        if np.count_nonzero(~np.isnan(matrix[:, c])) / n_rows > 0.1:
            continue
        cells = [row[c].strip() for row in data_tokens if c < len(row) and row[c].strip()]
        hits = [cell for cell in cells if _COMMA_NUMBER_RE.match(cell)]
        # cells[0] may be the header itself: with no recognisable number in
        # the file, layout detection cannot tell the header from the data.
        if hits and all(_COMMA_NUMBER_RE.match(cell) for cell in cells[1:]):
            raise ValueError(
                f"Column '{header}' in {file_name} writes numbers with a comma "
                f"(e.g. '{hits[0]}'); re-export it with '.' as the decimal separator."
            )
