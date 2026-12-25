import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ImageFilterFields } from "./FilterFields";
import { emptyForm } from "./mapOpsForm";

describe("ImageFilterFields", () => {
  it("says the Sobel values are 8 times the per-pixel gradient, for Sobel only", () => {
    const { rerender } = render(<ImageFilterFields f={{ ...emptyForm(), imgKind: "sobel" }} set={() => {}} />);
    expect(screen.getByText(/8 times the change per pixel/)).toBeTruthy();
    rerender(<ImageFilterFields f={{ ...emptyForm(), imgKind: "gaussian" }} set={() => {}} />);
    expect(screen.queryByText(/8 times/)).toBeNull();
  });
});
