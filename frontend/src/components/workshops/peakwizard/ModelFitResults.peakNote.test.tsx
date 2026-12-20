import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ModelFitResults from "./ModelFitResults";

const base = {
  parameters: [], free: [], correlation: [], background: { kind: "constant", x_ref: 0 }, weighted: false,
  metrics: { objective: "ssr", n_points: 5, n_free: 3, dof: 2, ssr: 1, reduced_ssr: 0.5, chi2: null, reduced_chi2: null, r_squared: 1, adj_r_squared: 1, aic: 0, bic: 0 },
  success: true, message: "ok", n_evaluations: 3, x_range: [0, 10], n_dropped: 0, n_excluded: 0, warnings: [],
  curves: { x: [], y: [], y_err: null, model: [], background: [], components: [], residual: [], normalized_residual: null },
  peaks: [],
};
const centre = { code: "peak-centre-outside-range", peak: "p0", param: "center", value: 343, lo: 0, hi: 10, text: "The fitted peak centre (343) of peak p0 is outside the fitted range (0 to 10)." };
const wide = { code: "peak-wider-than-range", peak: "p0", param: "fwhm", value: 40, lo: 0, hi: 10, text: "The fitted peak width (40, full width) of peak p0 is wider than the fitted range (10)." };

describe("ModelFitResults - peak range notes", () => {
  it("shows the width note, and leaves the centre sentence to the warnings that already carry it", () => {
    render(<ModelFitResults r={{ ...base, peak_range_notes: [centre, wide] } as never} />);
    expect(screen.getByText(/is wider than the fitted range/)).toBeInTheDocument();
    expect(screen.queryByText(/centre \(343\)/)).toBeNull();
  });

  it("shows nothing for a clean fit", () => {
    render(<ModelFitResults r={{ ...base, peak_range_notes: [] } as never} />);
    expect(screen.queryByRole("note", { name: "Peak outside the fitted range" })).toBeNull();
  });
});
