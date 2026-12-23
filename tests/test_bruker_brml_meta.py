"""Count time and absorber factors kept by the 1-D .brml reader (Combine scans)."""

from pathlib import Path

import numpy as np
import pytest

from quantized.io.bruker_brml import import_bruker_brml

_ROOTS = [p / "test-data" for p in Path(__file__).resolve().parents if (p / "test-data").is_dir()]
CORPUS = (_ROOTS[0] if _ROOTS else Path("missing")) / "bruker" / "xrd" / "FAIRmat_2thomega.brml"


@pytest.mark.realdata
@pytest.mark.skipif(not CORPUS.exists(), reason="corpus file not present")
def test_brml_keeps_counting_time_and_attenuation() -> None:
    ds = import_bruker_brml(CORPUS)
    assert ds.metadata["counting_time"] > 0
    fac = np.asarray(ds.metadata["attenuation_factors"], dtype=float)
    assert fac.size == ds.values.shape[0] and fac.max() > 1.0
