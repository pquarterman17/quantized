"""Request fields for a source's K-alpha1 / K-alpha2 lines (powder XRD).

Mixed into the peak requests that can treat each peak as a tied doublet
(``calc.peak_ka2``). Both wavelengths must be present and plausible for the
doublet to apply; otherwise ``spec()`` is ``None`` and the request behaves as
it always did.
"""

from __future__ import annotations

from pydantic import BaseModel

from quantized.calc.peak_ka2 import Ka2Spec


class KaLinesFields(BaseModel):
    ka1_a: float | None = None  # K-alpha1 wavelength, Angstrom
    ka2_a: float | None = None  # K-alpha2 wavelength, Angstrom
    ka2_ratio: float | None = None  # I(K-alpha2) / I(K-alpha1); default 0.5

    def spec(self) -> Ka2Spec | None:
        return Ka2Spec.make(self.ka1_a, self.ka2_a, self.ka2_ratio)
