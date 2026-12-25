// A reduced-rank regression says so in the window, with F and p withheld and no
// band caption over a band that was not drawn.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BivariateView from "./BivariateView";

describe("BivariateView warnings", () => {
  it("shows the fit's and band's warning once, and dashes for F and p", () => {
    const warning = "this is a reduced-rank least-squares fit";
    render(
      <BivariateView
        result={{
          x: [1, 2, 3], y: [1, 2, 3], order: 3,
          regression: { N: 3, coeffs: [0, 1], R2: 1, fStat: null, fPvalue: null, yFit: [1, 2, 3], warnings: [warning] },
          band: { x: [1, 3], yFit: [1, 3], ciLo: [NaN, NaN], ciHi: [NaN, NaN], alpha: 0.05, interval: "confidence", warnings: [warning] },
        }}
        bandInterval="confidence"
        onBandIntervalChange={() => {}}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(warning);
    expect(screen.getAllByRole("cell").slice(-2).map((c) => c.textContent)).toEqual(["—", "—"]);
    expect(screen.queryByText(/range for the mean response/)).not.toBeInTheDocument();
  });
});
