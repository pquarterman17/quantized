"""Fit-function names against the local corpus (``realdata``; ledger F-123).

Expectations are computed at run time: the specimen's own known linear fit
(x = 1..8, slope -1.5, intercept 9.5) and the public files' parameter runs.
"""

from __future__ import annotations

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.calc.fit_models import FIT_MODELS
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.opju_fit_sessions import FIT_SESSIONS_KEY, fit_sessions

pytestmark = pytest.mark.realdata

_SPECIMEN = origin_corpus_dir() / "specimens" / "fitreport2.opju"
_DEGREE = (
    next((origin_corpus_dir() / "public").rglob("Degree of impact of single stock*.opju"), None)
    if (origin_corpus_dir() / "public").is_dir()
    else None
)
_F72 = (
    next(
        (origin_corpus_dir() / "public").rglob("F72_Femtosecond_Spectroscopy_TB_Product.opju"), None
    )
    if (origin_corpus_dir() / "public").is_dir()
    else None
)


@pytest.mark.skipif(not has_project(_SPECIMEN), reason="specimen not available")
def test_specimen_line_fit_is_named_and_reopens_with_its_parameters() -> None:
    (book, *_rest) = read_origin_books(_SPECIMEN)
    (rec,) = book.metadata[FIT_SESSIONS_KEY]
    assert rec["function"] == "Line" and rec["model"] == "Line"
    x = np.asarray(book.time, dtype=float)
    np.testing.assert_allclose(
        FIT_MODELS["Line"]["fcn"](x, np.asarray(rec["p0"])),
        book.values[:, rec["yChannel"]],
        rtol=1e-9,
    )


@pytest.mark.skipif(_DEGREE is None or not has_project(_DEGREE), reason="public file not available")
def test_public_file_names_its_function_with_the_parameters_of_its_run() -> None:
    sessions = fit_sessions(_DEGREE.read_bytes())  # type: ignore[union-attr]
    # two fits: the first tree carries no NodeID and was missed by the earlier reader
    assert [s.function for s in sessions] == ["HyperbolaMod", "AsymmetricGaussLT"]
    s = sessions[1]
    assert [n for n, _ in s.params] == ["y0", "A", "xc", "sig1", "sig2"]
    assert all(np.isfinite(v) for _, v in s.params)


@pytest.mark.skipif(_F72 is None or not has_project(_F72), reason="public file not available")
def test_user_functions_are_named_but_never_mapped() -> None:
    names = [s.function for s in fit_sessions(_F72.read_bytes())]  # type: ignore[union-attr]
    assert names and all(n.endswith("(User)") for n in names)
