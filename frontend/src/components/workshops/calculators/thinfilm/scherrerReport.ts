// Scherrer grain size card: what "Add to report" sends (pure). The card shows D in Å and in nm for the
// FWHM, wavelength and 2θ typed in; the calculation gives no error, so none is stated. No worksheet and no
// figure: it is a calculator.

import type { WindowReportSource } from "../../../../store/windowReportSend";

export interface ScherrerRun { fwhm: number; wavelength: number; twoTheta: number; D: number; D_nm: number; K: number }

export function scherrerReportSource(r: ScherrerRun): WindowReportSource {
  return {
    title: `Scherrer grain size - ${r.D_nm.toPrecision(4)} nm`,
    window: "scherrer",
    rows: [
      { name: "D", value: r.D, unit: "Å" },
      { name: "D", value: r.D_nm, unit: "nm" },
    ],
    settings: [
      "Scherrer equation D = Kλ / (β cos θ), with θ = 2θ / 2.",
      `FWHM β (° 2θ): ${r.fwhm}. Wavelength λ (Å): ${r.wavelength}. Peak position 2θ (°): ${r.twoTheta}. Shape factor K: ${r.K}.`,
    ],
    warnings: [],
    notes: ["The FWHM is taken as already corrected for the instrument. The calculation gives no uncertainty."],
    source: null, draft: null, datasetId: null,
    refs: [],
  };
}
