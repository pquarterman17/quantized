"""The function an ``.opju`` fit used: decode shape, mapping and stamping (ledger F-123).

The synthetic encoder writes the token stream Origin stores XML in (count byte then
literals, ``c0+`` repeat tokens), so the shape is pinned without private data; the
realdata anchors are in ``test_io_origin_fit_sessions_realdata.py``.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_origin_names import map_origin_function, registry_start
from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_fit_sessions import (
    FIT_SESSIONS_KEY,
    fit_sessions,
    mark_fit_sessions,
    text_blobs,
)


def _encode(text: str, *, repeats: bool = False) -> bytes:
    """``text`` as Origin's token stream: count-byte literal chunks (and, with ``repeats``,
    ``c0+`` repeat tokens for a run of 3 or more equal bytes), then a binary tail the
    reader must stop at."""
    data = text.encode()
    tokens: list[bytes] = []
    lit = bytearray()

    def flush() -> None:
        for i in range(0, len(lit), 127):
            part = bytes(lit[i : i + 127])
            tokens.append(bytes((len(part),)) + part)
        lit.clear()

    i = 0
    while i < len(data):
        n = 1
        while repeats and i + n < len(data) and data[i + n] == data[i] and n < 66:
            n += 1
        if n >= 3:
            flush()
            tokens.append(bytes((0xC0 | (n - 3), data[i])))
        else:
            lit += data[i : i + n]
        i += n
    flush()
    return b"\x00" * 9 + b"".join(tokens) + b"\x02\x00\x10" + b"\x00" * 9


def _tree(func: str, params: list[tuple[str, str]], x: str = "A", y: str = "B") -> str:
    nodes = "".join(f'<{n} NodeID="1">{v}</{n}><n_{n} NodeID="2">{n}</n_{n}>' for n, v in params)
    return (
        "<OriginStorage><NLT><OriginStorage><Data1><Name>B</Name>"
        f"<x1>[FitBook]Sheet1!{x}[1*:8*]</x1><y1>[FitBook]Sheet1!{y}[1*:8*]</y1></Data1>"
        f'{nodes}<xintercept NodeID="3">6.33</xintercept><func NodeID="4">{func}</func>'
        f'<nfuncparams NodeID="5">{len(params)}</nfuncparams>'
        "</OriginStorage></NLT></OriginStorage>"
    )


def test_text_blob_reassembles_count_bytes_and_stops_at_binary() -> None:
    text = _tree("Line", [("A", "9.5"), ("B", "-1.5")]) + "x" * 300
    (blob,) = text_blobs(_encode(text))
    assert blob[1].startswith("<OriginStorage><NLT>") and 'func NodeID="4">Line</func>' in blob[1]
    assert "\x00" not in blob[1]


def test_repeat_token_is_expanded() -> None:
    tree = _tree("Line", [("A", "6.33333333333333"), ("B", "-1.5")])
    raw = _encode(tree, repeats=True)
    assert b"6.33333333333333" not in raw  # really stored as a repeat run
    (s,) = fit_sessions(raw)
    assert s.params[0] == ("A", pytest.approx(6.33333333333333))


def test_session_has_function_params_in_order_and_source() -> None:
    (s,) = fit_sessions(_encode(_tree("Line", [("A", "9.5"), ("B", "-1.5")])))
    assert s.function == "Line"
    assert s.params == (("A", 9.5), ("B", -1.5))
    assert (s.book, s.sheet, s.x_col, s.y_col) == ("FitBook", "Sheet1", "A", "B")


def test_xf_variable_func_without_nfuncparams_is_not_the_fit_function() -> None:
    text = _tree("Line", [("A", "9.5"), ("B", "-1.5")])
    text = text.replace('<nfuncparams NodeID="5">2</nfuncparams>', "")
    assert fit_sessions(_encode(text)) == []


@pytest.mark.parametrize(
    "mutate",
    [
        lambda t: t.replace('<A NodeID="1">9.5</A>', '<A NodeID="1">nan</A>'),
        lambda t: t.replace('<n_B NodeID="2">B</n_B>', '<n_B NodeID="2">A</n_B>'),
        lambda t: t.replace("<Data1>", "<Data1></Data1><Data2>"),
    ],
)
def test_malformed_value_name_or_double_data_fails_closed(mutate) -> None:  # type: ignore[no-untyped-def]
    sessions = fit_sessions(_encode(mutate(_tree("Line", [("A", "9.5"), ("B", "-1.5")]))))
    assert all(s.book is None for s in sessions)  # a double Data node names no source
    if sessions:
        assert sessions[0].params[0][1] == 9.5 or sessions[0].book is None


def test_mapping_exact_name_case_insensitive_and_refusals() -> None:
    assert map_origin_function("Line", ["A", "B"]).model == "Line"
    assert map_origin_function("line", ["A", "B"]).model == "Line"
    unknown = map_origin_function("BesselK0withoffset", ["A", "B", "C"])
    assert unknown.model is None and "'BesselK0withoffset'" in str(unknown.refusal)
    user = map_origin_function("Gauss_F72 (User)", ["y0", "xc", "w", "A"])
    assert user.model is None and "(User)" in str(user.refusal)
    # right name, other parameters: a different function, refused naming both
    wrong = map_origin_function("Gauss", ["A", "Tc", "n"])
    assert wrong.model is None and "Gauss" in str(wrong.refusal) and "Tc" in str(wrong.refusal)


def test_sine_values_cross_into_the_registry_order() -> None:
    assert map_origin_function("Sine", ["y0", "xc", "w", "A"]).model == "Sine"
    # Origin order (y0, xc, w, A) -> registry order (xc, w, A, y0)
    assert registry_start("Sine", [1.0, 2.0, 3.0, 4.0]) == [2.0, 3.0, 4.0, 1.0]


def _book(**md: object) -> DataStruct:
    return DataStruct(
        time=np.arange(1.0, 9.0),
        values=(9.5 - 1.5 * np.arange(1.0, 9.0)).reshape(-1, 1),
        labels=("B",),
        units=("",),
        metadata={
            "origin_book": "FitBook",
            "x_column_name": "A",
            "origin_column_names": ["B"],
            **md,
        },
    )


def _stats_tree(func: str = "Line", sheet: str = "Sheet1") -> str:
    """A tree as Origin writes it, with the point count and residual sum of squares of
    ``_book()``'s data."""
    tree = _tree(func, [("A", "9.5"), ("B", "-1.5")]).replace("Sheet1", sheet)
    return tree.replace("<func ", '<pts NodeID="6">8.</pts><ssr NodeID="7">0.</ssr><func ')


def test_stamp_carries_the_registry_start_and_it_reproduces_the_data() -> None:
    raw = _encode(_stats_tree())
    (out,) = mark_fit_sessions([_book()], raw)
    (rec,) = out.metadata[FIT_SESSIONS_KEY]
    assert rec["model"] == "Line" and rec["refusal"] is None and rec["yChannel"] == 0
    x = np.arange(1.0, 9.0)
    y = FIT_MODELS["Line"]["fcn"](x, np.asarray(rec["p0"]))
    np.testing.assert_allclose(y, 9.5 - 1.5 * x, rtol=1e-12)


def test_stamp_records_a_refusal_naming_the_function() -> None:
    raw = _encode(_tree("MyUserFn (User)", [("A", "1"), ("B", "2")]))
    (out,) = mark_fit_sessions([_book()], raw)
    (rec,) = out.metadata[FIT_SESSIONS_KEY]
    assert rec["model"] is None and "MyUserFn (User)" in rec["refusal"] and "p0" not in rec


@pytest.mark.parametrize(
    "book",
    [
        {"origin_book": "Other"},
        {"x_column_name": "C"},
        {"origin_column_names": ["Z"]},
    ],
)
def test_session_attaches_only_to_the_book_and_columns_it_names(book: dict[str, object]) -> None:
    raw = _encode(_tree("Line", [("A", "9.5"), ("B", "-1.5")]))
    (out,) = mark_fit_sessions([_book(**book)], raw)
    assert FIT_SESSIONS_KEY not in out.metadata


_NONE = "-1.23456789e-300"  # Origin's missing value


def _with_stats(pts: str, ssr: str | None) -> str:
    stats = f'<pts NodeID="6">{pts}</pts>'
    stats += "" if ssr is None else f'<ssr NodeID="7">{ssr}</ssr>'
    return _tree("Line", [("A", "0"), ("B", "0")]).replace("<func ", stats + "<func ")


def test_a_fit_that_never_completed_is_not_a_saved_fit() -> None:
    # Origin's own tree for a one-row range: parameters 0, statistics missing
    assert fit_sessions(_encode(_with_stats("1", _NONE))) == []
    assert fit_sessions(_encode(_with_stats("1", None))) == []
    raw = _encode(_tree("Line", [("A", _NONE), ("B", "0")]))
    assert fit_sessions(raw) == []


def test_an_exact_fit_and_a_tree_without_statistics_are_still_fits() -> None:
    (exact,) = fit_sessions(_encode(_with_stats("2", "0")))
    assert (exact.pts, exact.ssr) == (2, 0.0)
    (bare,) = fit_sessions(_encode(_tree("Line", [("A", "9.5"), ("B", "-1.5")])))
    assert (bare.pts, bare.ssr) == (None, None)

