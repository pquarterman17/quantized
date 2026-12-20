import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import FitStartsOption, { DEFAULT_STARTS, MAX_STARTS } from "./FitStartsOption";

function Host({ disabled = false }: { disabled?: boolean }) {
  const [n, setN] = useState(1);
  return (
    <>
      <FitStartsOption starts={n} onStarts={setN} disabled={disabled} />
      <output data-testid="n">{n}</output>
    </>
  );
}

describe("FitStartsOption", () => {
  it("is off by default and shows no count until switched on", () => {
    render(<Host />);
    expect(screen.getByLabelText("Try several starting points")).not.toBeChecked();
    expect(screen.queryByLabelText("number of starting points")).toBeNull();
    expect(screen.getByTestId("n").textContent).toBe("1");
  });
  it("switching on asks for the default count, off returns to a single start", () => {
    render(<Host />);
    const box = screen.getByLabelText("Try several starting points");
    fireEvent.click(box);
    expect(screen.getByTestId("n").textContent).toBe(String(DEFAULT_STARTS));
    expect(screen.getByLabelText("number of starting points")).toBeInTheDocument();
    fireEvent.click(box);
    expect(screen.getByTestId("n").textContent).toBe("1");
  });
  it("cannot be changed while a fit runs, and the cap matches the server's", () => {
    render(<Host disabled />);
    expect(screen.getByLabelText("Try several starting points")).toBeDisabled();
    expect(MAX_STARTS).toBe(24);
  });
});
