"""UX-011: a ``.csv`` with no numeric column is refused, with the reason."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto


def _write(tmp_path: Path, text: str, name: str = "f.csv") -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


@pytest.mark.parametrize(
    "text",
    [
        "note, meeting on Monday, bring the samples\nthen, we measured, all went well\n"
        "finally, we left, early\n",
        "x7f,,,\n@@##,$$,%%\n??,!!,..\n",
        "name,colour\nalpha,red\nbeta,blue\n",
        "Sample\tOperator\nfilm one\tAlice\nfilm two\tBob\n",
        "only\nwords\nin\none\ncolumn\n",
    ],
)
def test_a_csv_without_a_single_numeric_column_is_refused(tmp_path: Path, text: str) -> None:
    with pytest.raises(ValueError, match="no column holds numbers"):
        import_auto(_write(tmp_path, text))


@pytest.mark.parametrize(
    "text",
    [
        "sample,operator,Tc\nfilm one,Alice,9.2\nfilm two,Bob,8.7\nfilm three,Alice,9.0\n",
        "Tc,sample,operator\n9.2,a,Alice\n8.7,b,Bob\n9.0,c,Alice\n",  # the number is X
        "date,event\n2026-01-02,cooled\n2026-01-03,measured\n2026-01-04,warmed\n",
        "10:00:01,cooled\n10:00:02,measured\n10:00:03,warmed\n",  # clock X, no header
    ],
)
def test_a_text_first_table_with_numbers_still_imports(tmp_path: Path, text: str) -> None:
    assert import_auto(_write(tmp_path, text)).values.shape[0] == 3


@pytest.mark.parametrize(
    "text",
    [
        "time,event\n10:00:01,cooled\n10:00:02,measured\n10:00:03,warmed\n",  # header missed
        "event,time\ncooled,10:00:01\nmeasured,10:00:02\n",
        "t,note\n0:01,a\n0:02,b\n0:03,c\n",
        "Sample,Tc\na,9.2\nb,pending\nc,pending\nd,pending\n",  # one number is a number
        "Sample,Tc\na,9.2\n" + "b,\n" * 11,
        "name;Tc\na;9,2\nb;pending\nc;pending\nd;pending\n",  # decimal comma
    ],
)
def test_a_table_holding_any_number_or_time_still_imports(tmp_path: Path, text: str) -> None:
    assert import_auto(_write(tmp_path, text)).values.size


@pytest.mark.parametrize(
    "cell",
    [
        "10 mT", "10mT", "1.5e3 Oe", "45%", "$12.50", "\u20ac12", "1 234,5", "(12.5)",
        "3.905(2)", "3.905 \u00b1 0.002", "<0.01", "\u22121.5", "45\u00b0", "10-20", "1:2",
        "1/2", "0x1F", "1.2\u00d710\u207b\u00b3", "5 Jan 2024",
    ],
)  # fmt: skip
def test_numbers_written_with_units_or_symbols_are_not_refused(
    tmp_path: Path, cell: str
) -> None:
    text = f'sample,value\na,"{cell}"\nb,"{cell}"\nc,"{cell}"\n'
    ds = import_auto(_write(tmp_path, text))
    assert ds.values.size  # not refused; read as categories, as before UX-011


@pytest.mark.parametrize(
    "text",
    [
        "name,code\nalpha,film1\nbeta,v2\n",
        "note,text\nday,3 samples were loaded before lunch today\nday,we left\n",
    ],
)
def test_digits_inside_names_or_sentences_are_not_numbers(tmp_path: Path, text: str) -> None:
    with pytest.raises(ValueError, match="no column holds numbers"):
        import_auto(_write(tmp_path, text))


def test_a_word_table_under_another_extension_is_unchanged(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "name,colour\nalpha,red\nbeta,blue\n", "f.txt"))
    assert ds.cat_levels
