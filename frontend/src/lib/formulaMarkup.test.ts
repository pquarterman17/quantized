import { describe, expect, it } from "vitest";

import { formulaMarkup } from "./formulaMarkup";

describe("formulaMarkup", () => {
  it("draws powers, subscripts, functions and roots as label markup", () => {
    expect(formulaMarkup("y0 + A1*exp(-x/t1)")).toBe("$y_{0}\\,+\\,A_{1}\\cdot \\mathrm{exp}(-x/t_{1})$");
    expect(formulaMarkup("a*x^2 + sqrt(2*pi)")).toBe("$a\\cdot x^{2}\\,+\\,\\sqrt{2\\cdot \\pi }$");
    expect(formulaMarkup("(x-xc)^(-1/c)")).toBe("$(x\\,-\\,xc)^{-1/c}$");
  });

  it("keeps a formula written in words as plain text", () => {
    expect(formulaMarkup("y0 for x below xc")).toBeNull();
    expect(formulaMarkup("y0 + A*Voigt(x-xc; wG, wL)")).toBeNull();
    expect(formulaMarkup("")).toBeNull();
  });
});
