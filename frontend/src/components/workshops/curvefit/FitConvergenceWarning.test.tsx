// A converged fit's warnings must reach the user, with the centred form when
// the powers-of-x parameters cannot rebuild the curve.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import FitConvergenceWarning from "./FitConvergenceWarning";

describe("FitConvergenceWarning", () => {
  it("shows a converged fit's warnings and the centred form, not the failure banner", () => {
    render(
      <FitConvergenceWarning
        result={{ exitFlag: 1, warnings: ["the powers-of-x parameters cannot rebuild this curve"], xCenter: 1700000000, xScale: 1800, coeffsScaled: [1, 2, -3] }}
      />,
    );
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("cannot rebuild this curve");
    expect(note).toHaveTextContent("y = (1) + (2)*u^1 + (-3)*u^2, with u = (x - 1700000000) / 1800");
    expect(note).not.toHaveTextContent("did not converge");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the failure banner, and says nothing for a clean fit", () => {
    const { rerender, container } = render(<FitConvergenceWarning result={{ exitFlag: 0, warnings: [] }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Fit did not converge");
    rerender(<FitConvergenceWarning result={{ exitFlag: 1, warnings: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
