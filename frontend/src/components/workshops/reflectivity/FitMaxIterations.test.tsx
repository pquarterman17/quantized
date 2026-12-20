import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import FitMaxIterations from "./FitMaxIterations";
import { DEFAULT_MAX_NFEV, MAX_NFEV } from "./reflFitModel";

function Host({ disabled = false }: { disabled?: boolean }) {
  const [n, setN] = useState(DEFAULT_MAX_NFEV);
  return (
    <>
      <FitMaxIterations value={n} onValue={setN} disabled={disabled} />
      <output data-testid="n">{n}</output>
    </>
  );
}

describe("FitMaxIterations", () => {
  it("shows the server's default and cap, and commits a typed budget and refuses one past the cap", () => {
    expect([DEFAULT_MAX_NFEV, MAX_NFEV]).toEqual([200, 2000]);
    render(<Host />);
    const box = screen.getByLabelText("Max. iterations") as HTMLInputElement;
    expect(box.value).toBe("200");
    fireEvent.change(box, { target: { value: "600" } });
    fireEvent.blur(box);
    expect(screen.getByTestId("n").textContent).toBe("600");
    fireEvent.change(box, { target: { value: "99999" } });
    fireEvent.blur(box);
    expect(screen.getByTestId("n").textContent).toBe("600"); // past the server's cap: the field reverts
  });
  it("cannot be changed while a fit runs", () => {
    render(<Host disabled />);
    expect(screen.getByLabelText("Max. iterations")).toBeDisabled();
  });
});
